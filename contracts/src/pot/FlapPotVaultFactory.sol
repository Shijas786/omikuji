// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {UpgradeableBeacon} from "solady/utils/UpgradeableBeacon.sol";
import {DirectLaunchVaultFactoryBase} from "src/flap/DirectLaunchVaultFactoryBase.sol";
import {Distribution} from "src/flap/Distribution.sol";
import {IPortalTypes} from "src/flap/IPortal.sol";
import {VaultDataSchema, FieldDescriptor, FactoryPolicy} from "src/flap/IVaultSchemas.sol";
import {FlapPotVault} from "./FlapPotVault.sol";
import {PotTerms} from "./PotCore.sol";
import {ConfidentialBNB} from "./ConfidentialBNB.sol";
import {PotDirectory} from "./PotDirectory.sol";

contract FlapPotVaultFactory is DirectLaunchVaultFactoryBase {
    address public immutable beacon;
    ConfidentialBNB public immutable cbnb;
    PotDirectory public immutable directory;
    CoprocessorConfig internal _fhe;
    /// @dev One ticket may cost at most 1% of the supply, so a round can always find enough players.
    uint256 public constant MAX_TICKET_SHARE = 100;

    error TicketTooBig();

    constructor(ConfidentialBNB cbnb_, PotDirectory directory_, CoprocessorConfig memory fhe) {
        cbnb = cbnb_;
        directory = directory_;
        _fhe = fhe;
        beacon = address(new UpgradeableBeacon(address(this), address(new FlapPotVault())));
    }

    function newVault(address token, address creator, uint8 launchKind, bytes calldata launchParams)
        external
        override
        onlyHub
        returns (address vault)
    {
        (IPortalTypes.CreateTaxTokenParams memory p, Distribution memory d, bytes memory data) = _validateLaunch(token, creator, launchKind, launchParams);
        _requireNoReserveDistribution(d);
        PotTerms memory terms = abi.decode(data, (PotTerms));
        if (terms.ticketSize > p.totalSupply / MAX_TICKET_SHARE) revert TicketTooBig();
        vault = LibClone.deployDeterministicERC1967BeaconProxy(beacon, bytes32(uint256(uint160(token))));
        FlapPotVault(payable(vault)).initialize(token, cbnb, terms, directory, _fhe);
    }

    function isQuoteTokenSupported(address quote) public view override returns (bool) {
        return quote == address(0) || quote == cbnb.underlying();
    }

    function vaultDataSchema() public pure override returns (VaultDataSchema memory schema) {
        schema.description = "Jackpot vault: round length, the most tickets one wallet can hold, and coins per ticket.";
        schema.fields = new FieldDescriptor[](3);
        schema.fields[0] = FieldDescriptor("roundLength", "uint32", "Round length in seconds", 0);
        schema.fields[1] = FieldDescriptor("maxTickets", "uint64", "Most tickets per wallet", 0);
        schema.fields[2] = FieldDescriptor("ticketSize", "uint256", "Coins per ticket", 18);
    }

    function factorySpecVersion() public pure override returns (string memory) {
        return "pl-v1";
    }

    function tokenCreationPolicies() public pure override returns (FactoryPolicy[] memory) {
        return new FactoryPolicy[](0);
    }

    function upgradeVaultImplementation(address implementation) external override onlyGuardian {
        UpgradeableBeacon(beacon).upgradeTo(implementation);
    }
}
