// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

/// @notice WBNB with encrypted balances. Prizes are paid in it so a payout never shows its amount.
contract ConfidentialBNB is ERC7984ERC20Wrapper {
    constructor(IERC20 wbnb, CoprocessorConfig memory fhe)
        ERC7984("Confidential BNB", "cBNB", "")
        ERC7984ERC20Wrapper(wbnb)
    {
        FHE.setCoprocessor(fhe);
    }
}
