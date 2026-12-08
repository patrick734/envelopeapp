// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {EnvelopesFeeVault} from "../src/EnvelopesFeeVault.sol";
import {Envelopes} from "../src/Envelopes.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Keeps 1% of every transfer.
contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 tax = value / 100;
            super._update(from, address(0xdead), tax);
            value -= tax;
        }
        super._update(from, to, value);
    }
}

/// A wallet that is a contract: it can refuse HYPE, or burn all the gas it's given.
contract Wallet {
    uint256 public mode; // 0 accept, 1 refuse, 2 burn gas

    function setMode(uint256 m) external {
        mode = m;
    }

    receive() external payable {
        if (mode == 1) revert("no");
        if (mode == 2) {
            while (true) {}
        }
    }
}

contract EnvelopesTest is Test {
    EnvelopesFeeVault vault;
    Envelopes en;
    Coin coin;

    address owner = makeAddr("owner");
    address ana = makeAddr("ana");
    address ben = makeAddr("ben");
    address cai = makeAddr("cai");
    address relayer = makeAddr("relayer");
    uint256 keyPk;
    address key;

    function setUp() public {
        vault = new EnvelopesFeeVault(owner, makeAddr("treasury"));
        en = new Envelopes(owner, payable(address(vault)), 50);
        coin = new Coin();
        (key, keyPk) = makeAddrAndKey("link key");
        vm.deal(ana, 1000 ether);
    }

    function _make(uint128 amount, uint16 shares, bool random) internal returns (uint256) {
        vm.prank(ana);
        return en.create{value: amount}(
            address(0), amount, shares, random, key, uint40(block.timestamp + 7 days), "Happy birthday"
        );
    }

    function _sig(uint256 pk, uint256 id, address wallet) internal view returns (bytes memory) {
        bytes32 h = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", en.claimHash(id, wallet)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, h);
        return abi.encodePacked(r, s, v);
    }

    function _claim(uint256 id, address wallet) internal returns (uint256) {
        bytes memory sig = _sig(keyPk, id, wallet);
        vm.prank(relayer);
        return en.claim(id, wallet, sig);
    }

    /// Expects a claim to revert with `err` (signing first, so the expectation applies to the claim itself).
    function _claimFails(uint256 id, address wallet, bytes4 err) internal {
        bytes memory sig = _sig(keyPk, id, wallet);
        vm.expectRevert(err);
        en.claim(id, wallet, sig);
    }

    function test_oneLinkOneShareToAWalletWithNoGas() public {
        uint256 id = _make(10 ether, 1, false);
        assertEq(address(en).balance, 10 ether);
        // ben has no HYPE at all; a friend (the relayer) submits the claim for him.
        assertEq(ben.balance, 0);
        uint256 got = _claim(id, ben);
        assertEq(got, 10 ether);
        assertEq(ben.balance, 9.95 ether);
        assertEq(address(vault).balance, 0.05 ether);
        Envelopes.Envelope memory e = en.getEnvelope(id);
        assertEq(e.claims, 1);
        assertEq(e.left, 0);
        assertEq(e.closedAt, block.timestamp);
        assertTrue(en.hasClaimed(id, ben));
        assertEq(en.claimedBy(ben)[0], id);
        assertEq(en.sentBy(ana)[0], id);
        Envelopes.Claim[] memory c = en.getClaims(id);
        assertEq(c.length, 1);
        assertEq(c[0].wallet, ben);
        assertEq(c[0].amount, 10 ether);
        // Nothing more to claim.
        _claimFails(id, cai, Envelopes.NotNow.selector);
    }

    function test_equalShares() public {
        uint256 id = _make(10 ether, 3, false);
        assertEq(_claim(id, ben), 3333333333333333333);
        assertEq(_claim(id, cai), 3333333333333333333);
        assertEq(_claim(id, ana), 3333333333333333334);
        assertEq(en.getEnvelope(id).left, 0);
        assertEq(address(en).balance, 0);
    }

    function test_randomSharesAddUpAndStayInBounds() public {
        uint256 id = _make(1 ether, 20, true);
        uint256 total;
        for (uint256 i; i < 20; ++i) {
            Envelopes.Envelope memory e = en.getEnvelope(id);
            uint256 waiting = 20 - i;
            uint256 got = _claim(id, makeAddr(string(abi.encode(i))));
            assertGt(got, 0);
            if (waiting > 1) assertLt(got, 2 * uint256(e.left) / waiting);
            total += got;
        }
        assertEq(total, 1 ether);
        assertEq(address(en).balance, 0);
    }

    function test_theSignatureNamesTheWallet() public {
        uint256 id = _make(10 ether, 2, false);
        bytes memory forBen = _sig(keyPk, id, ben);
        // Someone who sees ben's claim in flight can't point it at their own wallet.
        vm.prank(cai);
        vm.expectRevert(Envelopes.BadSignature.selector);
        en.claim(id, cai, forBen);
        // A key that isn't the envelope's can't claim.
        (, uint256 otherPk) = makeAddrAndKey("other key");
        bytes memory wrongKey = _sig(otherPk, id, cai);
        vm.expectRevert(Envelopes.BadSignature.selector);
        en.claim(id, cai, wrongKey);
        // A signature for another envelope doesn't carry over.
        uint256 id2 = _make(1 ether, 1, false);
        vm.expectRevert(Envelopes.BadSignature.selector);
        en.claim(id2, ben, forBen);
        vm.expectRevert(Envelopes.BadSignature.selector);
        en.claim(id, ben, hex"1234");
        en.claim(id, ben, forBen);
        // Once per wallet.
        vm.expectRevert(Envelopes.AlreadyClaimed.selector);
        en.claim(id, ben, forBen);
        _claimFails(id, address(0), Envelopes.NotAllowed.selector);
    }

    function test_closing() public {
        uint256 id = _make(9 ether, 3, false);
        _claim(id, ben);
        // Only the sender, before it expires.
        vm.prank(cai);
        vm.expectRevert(Envelopes.NotAllowed.selector);
        en.close(id);
        uint256 before = ana.balance;
        vm.prank(ana);
        en.close(id);
        assertEq(ana.balance - before, 6 ether);
        _claimFails(id, cai, Envelopes.NotNow.selector);
        vm.prank(ana);
        vm.expectRevert(Envelopes.NotNow.selector);
        en.close(id);
        assertEq(address(en).balance, 0);

        // After it expires: no claims, and anyone can return the rest to the sender.
        id = _make(4 ether, 2, true);
        vm.warp(block.timestamp + 7 days);
        _claimFails(id, ben, Envelopes.NotNow.selector);
        before = ana.balance;
        vm.prank(cai);
        en.close(id);
        assertEq(ana.balance - before, 4 ether);
        assertEq(en.getEnvelope(id).closedAt, block.timestamp);
    }

    function test_createRules() public {
        uint40 exp = uint40(block.timestamp + 1 days);
        vm.startPrank(ana);
        vm.expectRevert(Envelopes.BadAmount.selector);
        en.create(address(0), 0, 1, false, key, exp, "");
        vm.expectRevert(Envelopes.BadAmount.selector);
        en.create{value: 1}(address(0), 1, 0, false, key, exp, "");
        vm.expectRevert(Envelopes.BadAmount.selector);
        en.create{value: 1000}(address(0), 1000, 201, false, key, exp, "");
        vm.expectRevert(Envelopes.BadAmount.selector);
        en.create{value: 5}(address(0), 5, 6, true, key, exp, ""); // less than 1 unit a share
        vm.expectRevert(Envelopes.BadAmount.selector);
        en.create{value: 1 ether}(address(0), 2 ether, 1, false, key, exp, "");
        vm.expectRevert(Envelopes.BadTerms.selector);
        en.create{value: 1 ether}(address(0), 1 ether, 1, false, address(0), exp, "");
        vm.expectRevert(Envelopes.BadTerms.selector);
        en.create(ben, 1 ether, 1, false, key, exp, ""); // not a token
        vm.expectRevert(Envelopes.BadTerms.selector);
        en.create{value: 1 ether}(address(0), 1 ether, 1, false, key, uint40(block.timestamp), "");
        vm.expectRevert(Envelopes.BadTerms.selector);
        en.create{value: 1 ether}(address(0), 1 ether, 1, false, key, uint40(block.timestamp + 366 days), "");
        vm.expectRevert(Envelopes.BadText.selector);
        en.create{value: 1 ether}(address(0), 1 ether, 1, false, key, exp, string(new bytes(141)));
        en.create{value: 1 ether}(address(0), 1 ether, 200, true, key, exp, string(new bytes(140)));
        en.create{value: 1 ether}(address(0), 1 ether, 1, false, key, exp, "");
        vm.stopPrank();
        vm.expectRevert(Envelopes.BadEnvelope.selector);
        en.getEnvelope(2);
        vm.expectRevert(Envelopes.BadEnvelope.selector);
        en.close(2);
    }

    function test_tokenEnvelopesHaveNoFee() public {
        coin.mint(ana, 100e18);
        vm.startPrank(ana);
        coin.approve(address(en), 100e18);
        vm.expectRevert(Envelopes.BadAmount.selector);
        en.create{value: 1}(address(coin), 100e18, 4, true, key, uint40(block.timestamp + 1 days), "");
        uint256 id = en.create(address(coin), 100e18, 4, true, key, uint40(block.timestamp + 1 days), "Team drop");
        vm.stopPrank();
        uint256 a = _claim(id, ben);
        uint256 b = _claim(id, cai);
        assertEq(coin.balanceOf(ben), a);
        assertEq(coin.balanceOf(cai), b);
        assertEq(address(vault).balance, 0);
        vm.prank(ana);
        en.close(id);
        assertEq(coin.balanceOf(ana), 100e18 - a - b);
        assertEq(coin.balanceOf(address(en)), 0);
    }

    function test_taxedTokenIsRefused() public {
        TaxCoin tax = new TaxCoin();
        tax.mint(ana, 100e18);
        vm.startPrank(ana);
        tax.approve(address(en), 100e18);
        vm.expectRevert(Envelopes.BadAmount.selector);
        en.create(address(tax), 100e18, 1, false, key, uint40(block.timestamp + 1 days), "");
        vm.stopPrank();
    }

    function test_walletsThatRefuseOrBurnGasCantBlockAClaim() public {
        Wallet w = new Wallet();
        w.setMode(2);
        uint256 id = _make(2 ether, 2, false);
        _claim(id, address(w));
        assertEq(en.owed(address(w), address(0)), 0.995 ether);
        w.setMode(1);
        _claim(id, ben);
        // A sender wallet that refuses its refund can't block closing either.
        Wallet s = new Wallet();
        vm.deal(address(s), 1 ether);
        vm.prank(address(s));
        uint256 id2 =
            en.create{value: 1 ether}(address(0), 1 ether, 1, false, key, uint40(block.timestamp + 1 days), "");
        s.setMode(1);
        vm.prank(address(s));
        en.close(id2);
        assertEq(en.owed(address(s), address(0)), 1 ether);
        address[] memory t = new address[](1);
        vm.expectRevert(Envelopes.TransferFailed.selector);
        en.withdraw(address(w), t);
        w.setMode(0);
        s.setMode(0);
        en.withdraw(address(w), t);
        en.withdraw(address(s), t);
        assertEq(address(w).balance, 0.995 ether);
        assertEq(address(s).balance, 1 ether);
        vm.expectRevert(Envelopes.NothingOwed.selector);
        en.withdraw(address(w), t);
        assertEq(address(en).balance, 0);
    }

    function test_feeIsFixedPerEnvelope() public {
        uint256 a = _make(10 ether, 1, false);
        vm.prank(cai);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, cai));
        en.setFee(0);
        vm.prank(owner);
        vm.expectRevert(Envelopes.InvalidConfig.selector);
        en.setFee(201);
        vm.prank(owner);
        en.setFee(200);
        uint256 b = _make(10 ether, 1, false);
        assertEq(en.getEnvelope(a).feeBps, 50);
        assertEq(en.getEnvelope(b).feeBps, 200);
        _claim(a, ben);
        _claim(b, cai);
        assertEq(ben.balance, 9.95 ether);
        assertEq(cai.balance, 9.8 ether);
        assertEq(address(vault).balance, 0.25 ether);
    }

    function testFuzz_everythingAddsUp(
        uint96 amount,
        uint16 shares,
        uint8 claims,
        bool random,
        uint16 fee,
        bytes32 salt
    ) public {
        shares = uint16(bound(shares, 1, 200));
        amount = uint96(bound(amount, shares, type(uint96).max));
        claims = uint8(bound(claims, 0, shares));
        fee = uint16(bound(fee, 0, 200));
        vm.prank(owner);
        en.setFee(fee);
        vm.prevrandao(salt);
        vm.deal(ana, amount);
        vm.prank(ana);
        uint256 id =
            en.create{value: amount}(address(0), amount, shares, random, key, uint40(block.timestamp + 1 days), "");
        uint256 got;
        uint256 fees;
        for (uint256 i; i < claims; ++i) {
            address w = address(uint160(0x10000 + i));
            uint256 s = _claim(id, w);
            assertGt(s, 0);
            got += s;
            fees += s * fee / 10_000;
            assertEq(w.balance, s - s * fee / 10_000);
        }
        if (claims < shares) {
            vm.prank(ana);
            en.close(id);
            assertEq(ana.balance, uint256(amount) - got);
        } else {
            assertEq(got, amount);
        }
        assertEq(address(vault).balance, fees);
        assertEq(address(en).balance, 0);
    }
}
