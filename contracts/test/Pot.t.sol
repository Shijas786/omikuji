// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {OpenFourPotVault} from "src/pot/OpenFourPotVault.sol";
import {PotCore} from "src/pot/PotCore.sol";
import {PotDirectory} from "src/pot/PotDirectory.sol";
import {ConfidentialBNB} from "src/pot/ConfidentialBNB.sol";

contract Coin is ERC20("Coin", "C") {
    function mint(address to, uint256 a) external { _mint(to, a); }
    function deposit() external payable { _mint(msg.sender, msg.value); }
}

contract PotTest is TestFhevm {
    Coin coin; Coin wbnb; ConfidentialBNB cbnb; OpenFourPotVault pot;

    function setUp() public override {
        coin = new Coin(); wbnb = new Coin();
        CoprocessorConfig memory c = ZamaConfig.getEthereumCoprocessorConfig();
        cbnb = new ConfidentialBNB(IERC20(address(wbnb)), c);
        pot = OpenFourPotVault(payable(Clones.clone(address(new OpenFourPotVault(cbnb, new PotDirectory(), c)))));
        pot.initialize(address(coin), address(wbnb), address(this), new address[](0), abi.encode(uint32(60), uint64(1000), uint256(1 ether)));
    }

    function _name(uint160 n) internal pure returns (string memory) { return string.concat("player", vm.toString(uint256(n))); }

    function _join(uint160 n, uint256 amount) internal returns (address p) {
        p = makeAddr(_name(n));
        coin.mint(p, amount);
        vm.startPrank(p);
        coin.approve(address(pot), amount);
        pot.lock(amount);
        vm.stopPrank();
    }

    function _draw(uint256 batch) internal {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(pot).call{value: 1 ether}("");
        assertTrue(ok);
        vm.warp(pot.roundEndsAt());
        pot.startDraw();
        while (pot.drawing()) { uint256 g = gasleft(); pot.payNext(batch); emit log_named_uint("pay gas", g - gasleft()); }
    }

    function test_exactlyOneWinnerGetsTheWholePot() public {
        for (uint160 i; i < 11; ++i) _join(i, (i + 1) * 7 ether);
        for (uint256 r = 1; r <= 6; ++r) {
            _draw(r);
            uint256 winners; uint256 sum;
            for (uint160 i; i < 11; ++i) {
                uint64 v = decrypt(pot.payout(r, makeAddr(_name(i))), address(cbnb), _name(i));
                sum += v;
                if (v > 0) ++winners;
            }
            assertEq(winners, 1);
            assertEq(sum, 1e6);
        }
    }

    function test_ticketsAreCappedAndCoinsComeBack() public {
        address whale = _join(1, 50_000 ether);
        _join(2, 10 ether);
        assertEq(pot.ticketsOf(whale), 1000);
        assertEq(pot.totalTickets(), 1010);
        vm.prank(whale);
        pot.unlock();
        assertEq(coin.balanceOf(whale), 50_000 ether);
        assertEq(pot.totalTickets(), 10);
        assertEq(pot.playerCount(), 1);
    }

    function test_noEntryOrExitDuringDraw() public {
        address a = _join(1, 5 ether); _join(2, 5 ether); _join(3, 5 ether);
        (bool ok,) = address(pot).call{value: 1 ether}("");
        assertTrue(ok);
        vm.expectRevert(PotCore.TooEarly.selector);
        pot.startDraw();
        vm.warp(pot.roundEndsAt());
        pot.startDraw();
        vm.prank(a);
        vm.expectRevert(PotCore.DrawInProgress.selector);
        pot.unlock();
    }

    function test_lateLockGetsAlmostNoWeight() public {
        address early = _join(1, 100 ether);
        vm.warp(pot.roundEndsAt() - 1);
        address late = _join(2, 1000 ether);
        vm.warp(pot.roundEndsAt());
        assertEq(pot.weightOf(early), 6000);
        assertEq(pot.weightOf(late), 1000);
        assertEq(pot.totalWeight(), 7000);
        vm.prank(early);
        pot.unlock();
        assertEq(pot.totalWeight(), 1000);
    }

    function test_cancelledDrawRollsOver() public {
        _join(1, 5 ether); _join(2, 5 ether); _join(3, 5 ether);
        (bool ok,) = address(pot).call{value: 1 ether}("");
        assertTrue(ok);
        vm.warp(pot.roundEndsAt());
        pot.startDraw();
        vm.expectRevert(PotCore.TooEarly.selector);
        pot.cancelDraw();
        vm.warp(block.timestamp + 1 days);
        pot.cancelDraw();
        assertEq(pot.round(), 2);
        _draw(5);
        uint256 sum;
        for (uint160 i = 1; i < 4; ++i) sum += decrypt(pot.payout(2, makeAddr(_name(i))), address(cbnb), _name(i));
        assertEq(sum, 2e6);
    }

    function test_cancelledJackpotNeedsNoFreshBnb() public {
        _join(1, 5 ether); _join(2, 5 ether); _join(3, 5 ether);
        (bool ok,) = address(pot).call{value: 1 ether}("");
        assertTrue(ok);
        vm.warp(pot.roundEndsAt());
        pot.startDraw();
        vm.warp(block.timestamp + 1 days);
        pot.cancelDraw();
        assertEq(address(pot).balance, 0);
        vm.warp(pot.roundEndsAt());
        pot.startDraw();
        pot.payNext(3);
        uint256 sum;
        for (uint160 i = 1; i < 4; ++i) sum += decrypt(pot.payout(2, makeAddr(_name(i))), address(cbnb), _name(i));
        assertEq(sum, 1e6);
        assertEq(pot.carriedUnits(), 0);
        vm.warp(pot.roundEndsAt());
        vm.expectRevert(PotCore.EmptyRound.selector);
        pot.startDraw();
    }

    function test_partlyPaidJackpotIsNotAnnouncedAgain() public {
        _join(1, 5 ether); _join(2, 5 ether); _join(3, 5 ether);
        (bool ok,) = address(pot).call{value: 1 ether}("");
        assertTrue(ok);
        vm.warp(pot.roundEndsAt());
        pot.startDraw();
        pot.payNext(2);
        vm.warp(block.timestamp + 1 days);
        pot.cancelDraw();
        assertEq(pot.carriedUnits(), 0);
        _draw(3);
        (uint64 announced,,,,) = pot.draws(2);
        assertEq(announced, 1e6);
        uint256 sum;
        for (uint160 i = 1; i < 4; ++i) {
            sum += decrypt(pot.payout(2, makeAddr(_name(i))), address(cbnb), _name(i));
            if (i < 3) sum += decrypt(pot.payout(1, makeAddr(_name(i))), address(cbnb), _name(i));
        }
        assertEq(sum, 2e6);
    }

    function testFuzz_weightsAlwaysAddUp(uint256 seed) public {
        for (uint160 i; i < 6; ++i) {
            _join(i, (2 + (seed >> (i * 8)) % 2000) * 1 ether);
            vm.warp(block.timestamp + (seed >> (i * 5)) % 40);
        }
        vm.prank(makeAddr(_name(uint160(seed % 6))));
        pot.unlock();
        vm.warp(block.timestamp + seed % 90);
        uint256 sum;
        for (uint256 i; i < pot.playerCount(); ++i) sum += pot.weightOf(pot.players(i));
        assertEq(sum, pot.totalWeight());
    }

    function test_needsThreePlayersAndRealStakes() public {
        _join(1, 100_000 ether); _join(2, 100_000 ether);
        vm.deal(address(pot), 1 ether);
        vm.warp(pot.roundEndsAt());
        vm.expectRevert(PotCore.EmptyRound.selector);
        pot.startDraw();
        address dust = makeAddr("dust");
        coin.mint(dust, 2 ether);
        vm.startPrank(dust);
        coin.approve(address(pot), 2 ether);
        vm.expectRevert(PotCore.TooFewCoins.selector);
        pot.lock(2 ether);
        vm.stopPrank();
        _join(3, 100 ether);
        pot.startDraw();
        assertTrue(pot.drawing());
    }
}
