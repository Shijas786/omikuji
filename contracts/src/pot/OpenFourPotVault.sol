// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {PotCore, PotTerms} from "./PotCore.sol";
import {ConfidentialBNB} from "./ConfidentialBNB.sol";
import {PotDirectory} from "./PotDirectory.sol";

/// @notice Jackpot template cloned by OpenFour's ForwardVault, which forwards the coin's trading tax here in BNB.
contract OpenFourPotVault is PotCore, Initializable {
    ConfidentialBNB public immutable cashToken;
    PotDirectory public immutable directory;
    address internal immutable _acl;
    address internal immutable _coprocessor;
    address internal immutable _kms;

    error WrongQuote();

    constructor(ConfidentialBNB cbnb_, PotDirectory directory_, CoprocessorConfig memory fhe) {
        cashToken = cbnb_;
        directory = directory_;
        (_acl, _coprocessor, _kms) = (fhe.ACLAddress, fhe.CoprocessorAddress, fhe.KMSVerifierAddress);
        _disableInitializers();
    }

    receive() external payable {
        _filled();
    }

    function initialize(address token, address quote, address, address[] calldata, bytes calldata data)
        external
        initializer
    {
        if (quote != cashToken.underlying()) revert WrongQuote();
        PotTerms memory terms = abi.decode(data, (PotTerms));
        _initPot(token, cashToken, terms, directory, CoprocessorConfig(_acl, _coprocessor, _kms));
    }

    function taxVaultToken() external view returns (address) {
        return address(coin);
    }

    function taxVaultQuote() external view returns (address) {
        return address(wbnb);
    }

    /// @dev The author fee is waived, so all of the tax reaches the jackpot.
    function authorWallet() external pure returns (address) {
        return address(0);
    }

    function onERC20TaxReceived(address, uint256) external {}
}
