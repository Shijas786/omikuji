import { parseAbi } from "viem";

export const potAbi = parseAbi([
  "function coin() view returns (address)",
  "function pot() view returns (uint256)",
  "function round() view returns (uint256)",
  "function roundLength() view returns (uint32)",
  "function roundStartedAt() view returns (uint256)",
  "function roundEndsAt() view returns (uint256)",
  "function drawing() view returns (bool)",
  "function cursor() view returns (uint256)",
  "function carriedUnits() view returns (uint64)",
  "function playerCount() view returns (uint256)",
  "function totalTickets() view returns (uint64)",
  "function totalWeight() view returns (uint128)",
  "function maxTickets() view returns (uint64)",
  "function ticketSize() view returns (uint256)",
  "function minLock() view returns (uint256)",
  "function draws(uint256) view returns (uint64 prizeUnits, uint64 weight, uint64 players, uint64 startedAt, bool finished)",
  "function startDraw()",
  "function payNext(uint256 count)",
]);
export const directoryAbi = parseAbi([
  "struct Entry { address pot; address coin; uint64 createdAt; }",
  "function count() view returns (uint256)",
  "function page(uint256 start, uint256 size) view returns (Entry[])",
]);
export const coinAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function totalSupply() view returns (uint256)",
  "function founder() view returns (address)",
  "function canDispatchTax() view returns (bool)",
  "function dispatchTax()",
  "function taxProcessor() view returns (address)",
  "function clonedVault() view returns (address)",
  "function dispatch()",
]);
export const coreAbi = parseAbi([
  "function tokens(address) view returns (uint32 version, address creator, uint256 presetId, address token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address tokenModule, address customData, uint256 createBlock, bool exists, bool paused, bool antiSniperEnabled)",
]);
export const portalAbi = parseAbi(["function getLaunchVault(address) view returns (address vault, address factory)"]);
export const factoryAbi = parseAbi(["function getPair(address,address) view returns (address)", "function factory() view returns (address)"]);
export const eventsAbi = parseAbi([
  "event TradeExecuted(address indexed token, address indexed trader, uint256 indexed presetId, bool isBuy, address quoteAsset, address vault, uint256 requestedTokenAmount, uint256 tokenAmount, uint256 curveQuoteAmount, uint256 traderQuoteAmount, uint256 lastPrice, uint256 slippageLimit, uint256 protocolFee, uint256 taxFee, uint256 devFee, uint256 antiSniperFee, uint256 totalRaised, uint256 remainingForSale)",
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
  "event PotFilled(uint256 amount)",
  "event DrawStarted(uint256 indexed round, uint64 prizeUnits, uint64 weight, uint256 players)",
  "event TicketSealed(uint256 indexed round, address indexed player)",
  "event DrawFinished(uint256 indexed round)",
]);
