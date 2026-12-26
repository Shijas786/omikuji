// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;
import {Test} from "forge-std/Test.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IPortal, IPortalTypes} from "src/flap/IPortal.sol";
import {Distribution} from "src/flap/Distribution.sol";
import {FlapPotVault} from "src/pot/FlapPotVault.sol";
interface IR { function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256,address[] calldata,address,uint256) external payable; function swapExactTokensForETHSupportingFeeOnTransferTokens(uint256,uint256,address[] calldata,address,uint256) external; }
interface IT { function taxProcessor() external view returns(address); function balanceOf(address) external view returns(uint256); function approve(address,uint256) external; }
interface IP { function dispatch() external; }
contract FlapForkTest is Test {
    IPortal P = IPortal(0x000042108465206185A077Edc3F3fd2b49060000);
    address constant WB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    IR constant R = IR(0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3);
    address F = vm.envOr("FACTORY", address(0xEC0BF93595A9B49C01Cd07C0017a71e3566a2D4c));
    receive() external payable {}
    function launch(uint256 q, uint256 n) public returns (address token) {
        IPortalTypes.FeeConfig[] memory f = new IPortalTypes.FeeConfig[](1);
        f[0] = IPortalTypes.FeeConfig(IPortalTypes.FeeSlotType.VAULT, 10000, abi.encode(IPortalTypes.FeeConfigVault({vaultFactory: F, vaultData: abi.encode(uint32(120), uint64(1e6), uint256(1 ether))})));
        IPortalTypes.CreateTaxTokenParams memory p;
        p.name = "Pot"; p.symbol = "POT"; p.meta = "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq"; p.totalSupply = 1e9 ether; p.poolToken = 1e9 ether; p.poolQuote = q;
        p.buyTaxRate = 300; p.sellTaxRate = 300; p.taxDuration = 30 days; p.antiFarmerDuration = 1 days; p.feeConfigs = f;
        for (uint256 i = n << 64;; ++i) { p.salt = keccak256(abi.encode(i)); if (uint16(uint160(Clones.predictDeterministicAddress(0x7777c57ff7dc441c1715b2e36fa581c48B782222, p.salt, address(P)))) == 0x7777) break; }
        Distribution memory d; IPortalTypes.CreatorBuyParams memory b;
        (token,) = P.launchTaxTokenV2{value: q}(p, d, b);
    }
    function test_floor() public {
        vm.deal(address(this), 1000 ether);
        uint256 lo = 0.01 ether; uint256 hi = 10 ether;
        try this.launch(lo, 1) { emit log("0.01 BNB is enough"); return; } catch (bytes memory e) { emit log_bytes(e); }
        for (uint256 i = 2; i < 10; ++i) { uint256 m = (lo + hi) / 2; uint256 s = vm.snapshotState(); bool ok; try this.launch(m, i) { ok = true; } catch {} vm.revertToState(s); if (ok) hi = m; else lo = m; }
        emit log_named_decimal_uint("min poolQuote BNB", hi, 18);
    }
    function test_taxReachesPot() public {
        vm.deal(address(this), 1000 ether);
        address t = launch(10 ether, 99);
        (address v,) = P.getLaunchVault(t);
        vm.warp(block.timestamp + 601);
        address[] memory a = new address[](2); address[] memory b = new address[](2); (a[0], a[1]) = (WB, t); (b[0], b[1]) = (t, WB);
        IT(t).approve(address(R), type(uint256).max);
        for (uint256 i; i < 30 && v.balance == 0; ++i) {
            R.swapExactETHForTokensSupportingFeeOnTransferTokens{value: 5 ether}(0, a, address(this), block.timestamp);
            R.swapExactTokensForETHSupportingFeeOnTransferTokens(IT(t).balanceOf(address(this)) / 2, 0, b, address(this), block.timestamp);
            address proc = IT(t).taxProcessor();
            try IP(proc).dispatch() {} catch {}
        }
        emit log_named_decimal_uint("pot", FlapPotVault(payable(v)).pot(), 18);
        assertGt(v.balance, 0);
        assertEq(address(FlapPotVault(payable(v)).coin()), t);
    }
}
