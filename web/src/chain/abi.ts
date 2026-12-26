import { parseAbi } from "viem";

export const potAbi = parseAbi([
  "function lock(uint256 amount)",
  "function unlock()",
  "function startDraw()",
  "function payNext(uint256 count)",
  "function cancelDraw()",
  "function round() view returns (uint256)",
  "function drawing() view returns (bool)",
  "function locked(address) view returns (uint256)",
  "function ticketsOf(address) view returns (uint64)",
  "function weightOf(address) view returns (uint128)",
  "function totalWeight() view returns (uint128)",
  "function minLock() view returns (uint256)",
  "function ticketSize() view returns (uint256)",
  "function payout(uint256 round, address player) view returns (bytes32)",
  "error DrawInProgress()",
  "error NoDraw()",
  "error TooEarly()",
  "error EmptyRound()",
  "error TooFewCoins()",
  "error BadTerms()",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address, address) view returns (uint256)",
  "function approve(address, uint256) returns (bool)",
  "function withdraw(uint256)",
]);

export const cbnbAbi = parseAbi([
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function unwrap(address from, address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
  "event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 amount)",
]);

const CREATE = [
  "struct Init { string name; string symbol; string tokenUri; uint256 maxSupply; uint256 saleAmount; uint256 raiseAmount; address quoteAsset; bytes32 tokenSalt; bytes tokenParams; bytes vaultParams; bytes curveParams; bytes tradeParams; bytes migrateParams; bytes customDataParams; }",
  "struct Create { uint256 requestId; uint256 presetId; uint256 validTimestamp; uint256 createFee; uint256 presaleQuote; bool antiSniperEnabled; address partner; Init init; }",
] as const;
export const createArgsAbi = ["Create args", ...CREATE] as const;

export const coreAbi = parseAbi([
  "function createToken(bytes createArgs, bytes signature) payable returns (address)",
  "function buyByBudget(address token, uint256 maxPayAmount, uint256 minAmountOut, uint256 options, bytes proof) payable",
  "function sell(address token, uint256 amount, uint256 minQuoteRecvAmount, uint256 options, bytes proof)",
  "event TokenCreated(uint256 requestId, uint256 indexed presetId, address indexed creator, address indexed token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, uint256 initialPrice, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address customData, address tokenModule, string tokenMetaUri, uint256 flags, bytes encodedTags)",
]);

export const toolsAbi = parseAbi([
  "struct Quote { uint256 curveQuote; uint256 totalFee; uint256 userPays; uint256 userReceives; uint256 tokenAmount; uint256 executionPrice; }",
  "function estimateBuyByBudget(address token, address trader, uint256 maxQuotePayAmount, uint256 options, bytes proof) returns (Quote)",
  "function estimateSell(address token, address trader, uint256 amount, uint256 options, bytes proof) returns (Quote)",
]);

export const routerAbi = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[])",
  "function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable",
  "function swapExactTokensForETHSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);

export const flapPortalAbi = parseAbi([
  "struct FeeConfig { uint8 feeType; uint16 bps; bytes configData; }",
  "struct TaxToken { string name; string symbol; string meta; uint256 totalSupply; bytes32 salt; address quoteToken; uint8 dexId; uint256 poolQuote; uint256 poolToken; uint16 buyTaxRate; uint16 sellTaxRate; uint32 taxDuration; uint32 antiFarmerDuration; FeeConfig[] feeConfigs; uint8 antiSniperMode; uint32 exemptWindow; address[] exemptAddrs; uint256 creatorBuyQuote; bytes32 extensionID; bytes extensionData; address commissionReceiver; }",
  "struct Distribution { uint8 target; address strategy; uint128 amount; bytes configData; }",
  "struct CreatorBuy { uint256 minOutputAmount; bytes permitData; }",
  "function launchTaxTokenV2(TaxToken p, Distribution distribution, CreatorBuy creatorBuy) payable returns (address token, address pool)",
  "function getLaunchVault(address token) view returns (address vault, address vaultFactory)",
]);
