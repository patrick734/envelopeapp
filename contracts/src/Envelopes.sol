// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/**
 * @title Envelopes
 * @notice Send HYPE or a token as a link. The sender locks an amount and splits it into `shares`; the link carries a
 *         one-time key (its address is `claimKey`) that never touches the chain. Whoever has the link signs, with that
 *         key, the wallet the share should go to, and anyone (that wallet, or a friend paying the gas for them)
 *         submits the claim. The signature names the receiving wallet, so a claim seen in flight can't be redirected.
 *
 *         Each wallet can claim once per envelope. Shares are equal, or random ("lucky"), each between 1 unit and
 *         twice the average of what's left, the last share taking the rest. The random order is fixed when the
 *         envelope is made and is public, so it's for fun, not a secret.
 *
 *         The sender can close an envelope at any time and take back what's left; after it expires, anyone can close it
 *         for them. Anyone with the link can claim, so it should only be shared with the people it's meant for.
 *
 *         The fee (`feeBps` when the envelope was made, 0.5% at launch, at most 2%) is taken only from HYPE as it's
 *         claimed, and goes to the fee vault. Returns to the sender and token envelopes carry no fee. Payments that a
 *         wallet won't accept wait in the contract for that wallet. The contract owner can change only the fee for
 *         envelopes made afterwards.
 */
contract Envelopes is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Envelope {
        address sender;
        address token; // address(0) = HYPE
        address claimKey; // the address of the key in the link
        uint128 amount;
        uint128 left; // not yet claimed or returned
        uint40 createdAt;
        uint40 expiresAt; // no claims from then on
        uint40 closedAt; // when the last share was claimed or the rest returned; 0 while open
        uint16 shares;
        uint16 claims;
        uint16 feeBps; // fixed when it's made
        bool random;
        bytes32 seed; // the random order; public
        string memo;
    }

    struct Claim {
        address wallet;
        uint128 amount;
        uint40 at;
    }

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint16 public constant MAX_SHARES = 200;
    uint256 public constant MAX_TERM = 365 days;
    uint256 public constant MAX_TEXT = 140;
    address public constant HYPE = address(0);
    /// Gas given to a wallet receiving HYPE. Wallets that need more withdraw it instead.
    uint256 public constant PUSH_GAS = 50_000;

    address payable public immutable feeVault;
    uint16 public feeBps;

    Envelope[] private _envelopes;
    mapping(uint256 id => Claim[]) private _claims;
    mapping(uint256 id => mapping(address wallet => bool)) public hasClaimed;
    mapping(address sender => uint256[]) private _sentBy;
    mapping(address wallet => uint256[]) private _claimedBy;

    mapping(address wallet => mapping(address token => uint256)) public owed;

    event Created(
        uint256 indexed id,
        address indexed sender,
        address token,
        uint256 amount,
        uint16 shares,
        bool random,
        address claimKey,
        uint256 expiresAt,
        uint16 feeBps,
        string memo
    );
    event Claimed(uint256 indexed id, address indexed wallet, address indexed by, uint256 amount, uint256 fee);
    event Closed(uint256 indexed id, address indexed by, uint256 returned);
    event Paid(address indexed wallet, address indexed token, uint256 amount, bool delivered);
    event Withdrawn(address indexed wallet, address indexed token, uint256 amount);
    event FeeSet(uint16 feeBps);

    error InvalidConfig();
    error BadEnvelope();
    error BadTerms();
    error BadText();
    error BadAmount();
    error BadSignature();
    error AlreadyClaimed();
    error NotAllowed();
    error NotNow();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _setFee(feeBps_);
    }

    // ------------------------------------------------------------------ making

    /// @notice Locks `amount` of `token` (send HYPE with the call, or approve the token first), split into `shares`.
    ///         `claimKey` is the address of the key the link carries. Claims are open until `expiresAt`.
    function create(
        address token,
        uint128 amount,
        uint16 shares,
        bool random,
        address claimKey,
        uint40 expiresAt,
        string calldata memo
    ) external payable nonReentrant returns (uint256 id) {
        if (shares == 0 || shares > MAX_SHARES || amount < shares) revert BadAmount();
        if (claimKey == address(0) || (token != HYPE && token.code.length == 0)) revert BadTerms();
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_TERM) revert BadTerms();
        if (bytes(memo).length > MAX_TEXT) revert BadText();

        id = _envelopes.length;
        Envelope storage e = _envelopes.push();
        e.sender = msg.sender;
        e.token = token;
        e.claimKey = claimKey;
        e.amount = amount;
        e.left = amount;
        e.createdAt = uint40(block.timestamp);
        e.expiresAt = expiresAt;
        e.shares = shares;
        e.feeBps = feeBps;
        e.random = random;
        if (random) e.seed = keccak256(abi.encode(block.prevrandao, blockhash(block.number - 1), id, msg.sender));
        e.memo = memo;
        _sentBy[msg.sender].push(id);
        _take(token, amount);
        emit Created(id, msg.sender, token, amount, shares, random, claimKey, expiresAt, e.feeBps, memo);
    }

    // ---------------------------------------------------------------- claiming

    /// @notice Claims the next share of envelope `id` to `wallet`. `signature` is the link's key signing
    ///         `claimHash(id, wallet)` as a personal message. Anyone can submit it.
    function claim(uint256 id, address wallet, bytes calldata signature)
        external
        nonReentrant
        returns (uint256 amount)
    {
        Envelope storage e = _get(id);
        if (e.closedAt != 0 || block.timestamp >= e.expiresAt) revert NotNow();
        if (wallet == address(0)) revert NotAllowed();
        if (hasClaimed[id][wallet]) revert AlreadyClaimed();
        (address signer, ECDSA.RecoverError err,) =
            ECDSA.tryRecover(MessageHashUtils.toEthSignedMessageHash(claimHash(id, wallet)), signature);
        if (err != ECDSA.RecoverError.NoError || signer != e.claimKey) revert BadSignature();

        amount = _nextShare(e);
        e.claims += 1;
        e.left -= uint128(amount);
        if (e.claims == e.shares) e.closedAt = uint40(block.timestamp);
        hasClaimed[id][wallet] = true;
        _claims[id].push(Claim(wallet, uint128(amount), uint40(block.timestamp)));
        _claimedBy[wallet].push(id);

        uint256 fee = e.token == HYPE ? amount * e.feeBps / BPS : 0;
        if (fee > 0) {
            (bool ok,) = feeVault.call{value: fee}("");
            if (!ok) revert TransferFailed();
        }
        _pay(wallet, e.token, amount - fee);
        emit Claimed(id, wallet, msg.sender, amount, fee);
    }

    /// @notice Closes an envelope and returns what's left to its sender: the sender at any time, anyone once it has
    ///         expired.
    function close(uint256 id) external nonReentrant {
        Envelope storage e = _get(id);
        if (e.closedAt != 0) revert NotNow();
        if (msg.sender != e.sender && block.timestamp < e.expiresAt) revert NotAllowed();
        uint256 back = e.left;
        e.left = 0;
        e.closedAt = uint40(block.timestamp);
        _pay(e.sender, e.token, back);
        emit Closed(id, msg.sender, back);
    }

    /// @notice Withdraws what's waiting for `wallet` (payments its wallet didn't accept), to that wallet.
    function withdraw(address wallet, address[] calldata tokens) external nonReentrant {
        bool any;
        for (uint256 i; i < tokens.length; ++i) {
            uint256 amount = owed[wallet][tokens[i]];
            if (amount == 0) continue;
            owed[wallet][tokens[i]] = 0;
            if (!_tryTransfer(tokens[i], wallet, amount)) revert TransferFailed();
            emit Withdrawn(wallet, tokens[i], amount);
            any = true;
        }
        if (!any) revert NothingOwed();
    }

    // -------------------------------------------------------------------- reads

    /// @notice What the link's key signs (as a personal message) to send a share of envelope `id` to `wallet`.
    function claimHash(uint256 id, address wallet) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), block.chainid, id, wallet));
    }

    function envelopeCount() external view returns (uint256) {
        return _envelopes.length;
    }

    function getEnvelope(uint256 id) public view returns (Envelope memory) {
        return _get(id);
    }

    function getEnvelopes(uint256[] calldata ids) external view returns (Envelope[] memory out) {
        out = new Envelope[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = _get(ids[i]);
        }
    }

    /// @notice Every claim on an envelope, in order.
    function getClaims(uint256 id) external view returns (Claim[] memory) {
        _get(id);
        return _claims[id];
    }

    /// @notice Envelopes a wallet made.
    function sentBy(address sender) external view returns (uint256[] memory) {
        return _sentBy[sender];
    }

    /// @notice Envelopes a wallet received a share of.
    function claimedBy(address wallet) external view returns (uint256[] memory) {
        return _claimedBy[wallet];
    }

    function owedMany(address wallet, address[] calldata tokens) external view returns (uint256[] memory out) {
        out = new uint256[](tokens.length);
        for (uint256 i; i < tokens.length; ++i) {
            out[i] = owed[wallet][tokens[i]];
        }
    }

    // -------------------------------------------------------------------- owner

    /// @notice Changes the fee for envelopes made from now on. Existing ones keep theirs.
    function setFee(uint16 feeBps_) external onlyOwner {
        _setFee(feeBps_);
    }

    // ----------------------------------------------------------------- internal

    function _get(uint256 id) private view returns (Envelope storage) {
        if (id >= _envelopes.length) revert BadEnvelope();
        return _envelopes[id];
    }

    /// Equal shares are amount / shares, the last taking the remainder. Random shares are 1 to twice the average of
    /// what's left, always leaving at least 1 unit for each share still to come; the last takes the rest.
    function _nextShare(Envelope storage e) private view returns (uint256) {
        uint256 waiting = e.shares - e.claims;
        uint256 left = e.left;
        if (waiting == 1) return left;
        if (!e.random) return e.amount / e.shares;
        uint256 max = 2 * left / waiting;
        uint256 share = max < 2 ? 1 : 1 + uint256(keccak256(abi.encode(e.seed, e.claims))) % (max - 1);
        uint256 cap = left - (waiting - 1);
        return share > cap ? cap : share;
    }

    function _take(address token, uint256 amount) private {
        if (token == HYPE) {
            if (msg.value != amount) revert BadAmount();
        } else {
            if (msg.value != 0) revert BadAmount();
            uint256 before = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            // A token that takes a cut in transit would leave the envelope short of what it promises.
            if (IERC20(token).balanceOf(address(this)) - before != amount) revert BadAmount();
        }
    }

    /// Tries to deliver; if the wallet won't take it, it waits in `owed` for them. HYPE is sent with limited gas and
    /// without copying what the wallet returns, so no wallet can block a claim or a close.
    function _pay(address to, address token, uint256 amount) private {
        if (amount == 0) return;
        bool ok;
        if (token == HYPE) {
            assembly ("memory-safe") {
                ok := call(PUSH_GAS, to, amount, 0, 0, 0, 0)
            }
        } else {
            ok = _tryTransfer(token, to, amount);
        }
        if (!ok) owed[to][token] += amount;
        emit Paid(to, token, amount, ok);
    }

    function _tryTransfer(address token, address to, uint256 amount) private returns (bool ok) {
        if (token == HYPE) {
            (ok,) = to.call{value: amount}("");
            return ok;
        }
        bytes memory ret;
        (ok, ret) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        return ok && (ret.length == 0 ? token.code.length != 0 : abi.decode(ret, (bool)));
    }

    function _setFee(uint16 feeBps_) private {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidConfig();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }
}
