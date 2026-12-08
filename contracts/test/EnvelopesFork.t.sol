// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EnvelopesFeeVault} from "../src/EnvelopesFeeVault.sol";
import {Envelopes} from "../src/Envelopes.sol";

interface IJointly {
    function create(string calldata name, address[] calldata members, uint8 threshold) external returns (address);
}

/// On a fork of Elysium: a HYPE envelope whose shares go to a brand-new wallet with no gas (a friend submits the claim)
/// and to a live Jointly shared wallet, and a random $ROOM envelope that's partly claimed and then closed by its sender.
/// Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract EnvelopesFork -vv
contract EnvelopesForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    IJointly constant JOINTLY = IJointly(0x89D9d5288fD0e095cc9785a5B93DA0FCA05725B7);

    Envelopes en;
    uint256 keyPk;
    address key;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function _claim(uint256 id, address wallet, address by) internal returns (uint256) {
        bytes32 h = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", en.claimHash(id, wallet)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(keyPk, h);
        vm.prank(by);
        return en.claim(id, wallet, abi.encodePacked(r, s, v));
    }

    function test_envelopes() public {
        EnvelopesFeeVault vault = new EnvelopesFeeVault(address(this), makeAddr("treasury"));
        en = new Envelopes(address(this), payable(address(vault)), 50);
        (key, keyPk) = makeAddrAndKey("link key");
        (address ana, address friend) = (makeAddr("ana"), makeAddr("friend"));
        vm.deal(ana, 10 ether);

        // 2 HYPE in two equal shares.
        vm.prank(ana);
        uint256 id =
            en.create{value: 2 ether}(address(0), 2 ether, 2, false, key, uint40(block.timestamp + 1 days), "Welcome");

        // A brand-new wallet with nothing in it: a friend pays the gas and the share lands in the new wallet.
        address fresh = makeAddr("fresh");
        assertEq(fresh.balance, 0);
        _claim(id, fresh, friend);
        assertEq(fresh.balance, 0.995 ether);

        // A live 2-of-3 Jointly wallet takes the other share.
        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (makeAddr("a"), makeAddr("b"), makeAddr("c"));
        address w = JOINTLY.create("Club", m, 2);
        _claim(id, w, friend);
        assertEq(w.balance, 0.995 ether);
        assertEq(address(vault).balance, 0.01 ether);
        assertEq(en.owed(w, address(0)), 0);
        console2.log("shared wallet got (HYPE e18):", w.balance);

        // 1,000,000 $ROOM in 5 random shares; 3 are claimed, then ana takes back the rest. No fee on coins.
        deal(ROOM, ana, 1_000_000 ether);
        vm.startPrank(ana);
        IERC20(ROOM).approve(address(en), type(uint256).max);
        uint256 rid = en.create(ROOM, 1_000_000 ether, 5, true, key, uint40(block.timestamp + 1 days), "Room drop");
        vm.stopPrank();
        uint256 got;
        for (uint256 i; i < 3; ++i) {
            address who = makeAddr(string(abi.encode("holder", i)));
            uint256 s = _claim(rid, who, who);
            assertEq(IERC20(ROOM).balanceOf(who), s);
            got += s;
        }
        vm.prank(ana);
        en.close(rid);
        assertEq(IERC20(ROOM).balanceOf(ana), 1_000_000 ether - got);
        assertEq(IERC20(ROOM).balanceOf(address(en)), 0);
        assertEq(address(en).balance, 0);
    }
}
