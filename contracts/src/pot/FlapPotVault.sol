// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {DirectLaunchVaultBase} from "src/flap/DirectLaunchVaultBase.sol";
import {VaultUISchema, VaultMethodSchema, FieldDescriptor, ApproveAction} from "src/flap/IVaultSchemas.sol";
import {PotCore, PotTerms} from "./PotCore.sol";
import {ConfidentialBNB} from "./ConfidentialBNB.sol";
import {PotDirectory} from "./PotDirectory.sol";

/// @notice Jackpot vault for a Flap Pool Launch coin.
contract FlapPotVault is PotCore, DirectLaunchVaultBase, Initializable {
    constructor() {
        _disableInitializers();
    }

    receive() external payable {
        _filled();
    }

    function initialize(address coin_, ConfidentialBNB cbnb_, PotTerms calldata terms, PotDirectory directory, CoprocessorConfig calldata fhe)
        external
        initializer
    {
        _initPot(coin_, cbnb_, terms, directory, fhe);
    }

    /// @dev Flap's generated page asks for this to know which coin to approve.
    function taxToken() external view returns (address) {
        return address(coin);
    }

    function description() public pure override returns (string memory) {
        return "Jackpot vault: 100% of this vault's BNB revenue goes to one randomly drawn locker each round. The winner stays encrypted.";
    }

    function vaultUISchema() public pure override returns (VaultUISchema memory schema) {
        schema.vaultType = "JackpotVault";
        schema.description = "Lock coins for tickets. Each round one encrypted winner takes the BNB jackpot.";
        schema.methods = new VaultMethodSchema[](6);
        schema.methods[0].name = "pot";
        schema.methods[0].description = "BNB in the current jackpot.";
        schema.methods[0].outputs = new FieldDescriptor[](1);
        schema.methods[0].outputs[0] = FieldDescriptor("amount", "uint256", "Jackpot", 18);
        schema.methods[1] = _write("lock", "Lock coins for tickets.");
        schema.methods[1].inputs = new FieldDescriptor[](1);
        schema.methods[1].inputs[0] = FieldDescriptor("amount", "uint256", "Coins to lock", 18);
        schema.methods[1].approvals = new ApproveAction[](1);
        schema.methods[1].approvals[0] = ApproveAction("taxToken", "amount");
        schema.methods[2] = _write("unlock", "Take all your coins back. Not possible while a draw is running.");
        schema.methods[3] = _write("startDraw", "Start the draw once the round is over.");
        schema.methods[4] = _write("payNext", "Send the next players their sealed payout.");
        schema.methods[4].inputs = new FieldDescriptor[](1);
        schema.methods[4].inputs[0] = FieldDescriptor("count", "uint256", "How many players, up to 6", 0);
        schema.methods[5] = _write("cancelDraw", "Reopen the jackpot if a draw is stuck for a day.");
    }

    function _write(string memory name, string memory text) internal pure returns (VaultMethodSchema memory m) {
        (m.name, m.description, m.isWriteMethod) = (name, text, true);
    }
}
