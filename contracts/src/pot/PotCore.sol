// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, ebool, euint64, euint128} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ConfidentialBNB} from "./ConfidentialBNB.sol";
import {PotDirectory} from "./PotDirectory.sol";

interface IWBNB is IERC20 {
    function deposit() external payable;
}

struct PotTerms {
    uint32 roundLength;
    uint64 maxTickets;
    uint256 ticketSize;
}

/// @notice Trading tax fills a jackpot. Holders lock coins for tickets. The draw runs on encrypted numbers and pays
///         every player the same kind of transfer: one carries the jackpot, the rest carry zero.
/// @dev Locks and the jackpot size are public. The random target, the winner and each payout amount are encrypted.
abstract contract PotCore {
    using SafeERC20 for IERC20;

    /// @dev A draw nobody finishes within this time can be cancelled, so coins are never trapped.
    uint256 public constant DRAW_TIMEOUT = 1 days;
    /// @dev With fewer players an outsider could guess the winner.
    uint256 public constant MIN_PLAYERS = 3;
    /// @dev Every seat holds at least 1/10,000 of the supply, so dust wallets can't make a draw too costly to finish.
    uint256 public constant MAX_SEATS = 10_000;

    IERC20 public coin;
    IWBNB public wbnb;
    ConfidentialBNB public cbnb;
    uint32 public roundLength;
    uint64 public maxTickets;
    uint256 public ticketSize;

    uint256 public round;
    uint256 public roundStartedAt;
    uint256 public roundEndsAt;
    uint256 public drawStartedAt;
    bool public drawing;
    uint256 public cursor;
    uint64 public prizeUnits;
    uint64 public totalTickets;
    uint64 public drawWeight;
    /// @dev Jackpot of a draw cancelled before anyone was paid.
    uint64 public carriedUnits;

    /// @dev What anyone can check about a past draw.
    struct DrawRecord {
        uint64 prizeUnits;
        uint64 weight;
        uint64 players;
        uint64 startedAt;
        bool finished;
    }

    mapping(uint256 => DrawRecord) public draws;

    address[] public players;
    mapping(address => uint256) internal _seat; // index + 1
    mapping(address => uint256) public locked;

    /// @dev Weight is tickets multiplied by the seconds they were locked this round.
    struct Meter {
        uint64 round;
        uint64 updatedAt;
        uint128 weight;
    }

    mapping(address => Meter) internal _meter;
    Meter internal _totalMeter;
    mapping(uint256 => mapping(address => euint64)) public payout;

    euint64 internal _target;
    euint64 internal _prize;
    ebool internal _belowPrevious;
    uint64 internal _upper;

    event PotFilled(uint256 amount);
    event Locked(address indexed player, uint256 amount);
    event Unlocked(address indexed player, uint256 amount);
    event DrawStarted(uint256 indexed round, uint64 prizeUnits, uint64 weight, uint256 players);
    event TicketSealed(uint256 indexed round, address indexed player);
    event DrawFinished(uint256 indexed round);
    event DrawCancelled(uint256 indexed round);

    error DrawInProgress();
    error NoDraw();
    error TooEarly();
    error EmptyRound();
    error TooFewCoins();
    error BadTerms();

    function _initPot(address coin_, ConfidentialBNB cbnb_, PotTerms memory terms, PotDirectory directory, CoprocessorConfig memory fhe)
        internal
    {
        FHE.setCoprocessor(fhe);
        coin = IERC20(coin_);
        cbnb = cbnb_;
        wbnb = IWBNB(cbnb_.underlying());
        if (
            terms.roundLength < 60 || terms.roundLength > 30 days || terms.ticketSize == 0 || terms.maxTickets == 0
                || terms.maxTickets > 1e6
        ) revert BadTerms();
        roundLength = terms.roundLength;
        maxTickets = terms.maxTickets;
        ticketSize = terms.ticketSize;
        _openRound(1);
        directory.list(coin_);
    }

    function _openRound(uint256 next) internal {
        round = next;
        roundStartedAt = block.timestamp;
        roundEndsAt = block.timestamp + roundLength;
    }

    function _weight(Meter memory m, uint64 tickets, uint256 at) internal view returns (uint128) {
        if (m.round != round) return uint128(tickets) * uint128(at - roundStartedAt);
        return m.weight + uint128(tickets) * uint128(at - m.updatedAt);
    }

    /// @notice A player's draw weight right now, or at the moment the running draw froze it.
    function weightOf(address player) public view returns (uint128) {
        return _weight(_meter[player], ticketsOf(player), drawing ? drawStartedAt : block.timestamp);
    }

    function totalWeight() public view returns (uint128) {
        return _weight(_totalMeter, totalTickets, drawing ? drawStartedAt : block.timestamp);
    }

    function pot() public view returns (uint256) {
        return address(this).balance;
    }

    function ticketsOf(address player) public view returns (uint64) {
        uint256 t = locked[player] / ticketSize;
        return t > maxTickets ? maxTickets : uint64(t);
    }

    function minLock() public view returns (uint256) {
        uint256 floor = coin.totalSupply() / MAX_SEATS;
        return floor > ticketSize ? floor : ticketSize;
    }

    function playerCount() external view returns (uint256) {
        return players.length;
    }

    function lock(uint256 amount) external {
        if (drawing) revert DrawInProgress();
        uint256 before = coin.balanceOf(address(this));
        coin.safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = coin.balanceOf(address(this)) - before;
        uint64 old = ticketsOf(msg.sender);
        _meter[msg.sender] = Meter(uint64(round), uint64(block.timestamp), weightOf(msg.sender));
        _totalMeter = Meter(uint64(round), uint64(block.timestamp), totalWeight());
        locked[msg.sender] += received;
        if (locked[msg.sender] < minLock()) revert TooFewCoins();
        totalTickets = totalTickets - old + ticketsOf(msg.sender);
        if (_seat[msg.sender] == 0) {
            players.push(msg.sender);
            _seat[msg.sender] = players.length;
        }
        emit Locked(msg.sender, received);
    }

    function unlock() external {
        if (drawing) revert DrawInProgress();
        uint256 amount = locked[msg.sender];
        if (amount == 0) revert TooFewCoins();
        _totalMeter = Meter(uint64(round), uint64(block.timestamp), totalWeight() - weightOf(msg.sender));
        delete _meter[msg.sender];
        totalTickets -= ticketsOf(msg.sender);
        locked[msg.sender] = 0;
        uint256 i = _seat[msg.sender] - 1;
        address last = players[players.length - 1];
        players[i] = last;
        _seat[last] = i + 1;
        players.pop();
        delete _seat[msg.sender];
        coin.safeTransfer(msg.sender, amount);
        emit Unlocked(msg.sender, amount);
    }

    /// @notice Anyone can start the draw once the round is over.
    function startDraw() external {
        if (drawing) revert DrawInProgress();
        if (block.timestamp < roundEndsAt) revert TooEarly();
        uint256 rate = cbnb.rate();
        uint256 units = address(this).balance / rate;
        if (players.length < MIN_PLAYERS || units + carriedUnits == 0) revert EmptyRound();

        uint128 weight = totalWeight();
        if (weight == 0 || weight > type(uint64).max) revert EmptyRound();
        drawWeight = uint64(weight);
        drawStartedAt = block.timestamp;

        if (units > 0) {
            uint256 amount = units * rate;
            wbnb.deposit{value: amount}();
            IERC20(address(wbnb)).forceApprove(address(cbnb), amount);
            cbnb.wrap(address(this), amount);
        }
        units += carriedUnits;
        carriedUnits = 0;

        // target = floor(random * weight / 2^64), so no ticket is favoured by a visible amount.
        euint128 wide = FHE.mul(FHE.asEuint128(FHE.randEuint64()), weight);
        _target = FHE.asEuint64(FHE.shr(wide, uint8(64)));
        // The whole confidential balance, so a jackpot left by a cancelled draw rolls over.
        _prize = cbnb.confidentialBalanceOf(address(this));
        _belowPrevious = FHE.asEbool(false);
        FHE.allowThis(_target);
        FHE.allowThis(_belowPrevious);

        prizeUnits = uint64(units);
        draws[round] = DrawRecord(uint64(units), uint64(weight), uint64(players.length), uint64(block.timestamp), false);
        _upper = 0;
        cursor = 0;
        drawing = true;
        emit DrawStarted(round, uint64(units), uint64(weight), players.length);
    }

    /// @notice Send the next `count` players their sealed payout. Anyone can call it until everyone is paid.
    function payNext(uint256 count) external {
        if (!drawing) revert NoDraw();
        uint256 end = cursor + count;
        if (end > players.length) end = players.length;
        euint64 zero = FHE.asEuint64(0);
        for (uint256 i = cursor; i < end; ++i) {
            address player = players[i];
            _upper += uint64(weightOf(player));
            ebool below = FHE.lt(_target, _upper);
            ebool won = FHE.xor(below, _belowPrevious);
            euint64 amount = FHE.select(won, _prize, zero);
            _belowPrevious = below;
            FHE.allowTransient(amount, address(cbnb));
            euint64 sent = cbnb.confidentialTransfer(player, amount);
            payout[round][player] = sent;
            emit TicketSealed(round, player);
        }
        cursor = end;
        if (end == players.length) {
            drawing = false;
            draws[round].finished = true;
            emit DrawFinished(round);
            _openRound(round + 1);
        } else {
            FHE.allowThis(_belowPrevious);
        }
    }

    /// @notice Reopen the pot if a draw got stuck. An unpaid jackpot moves to the next round.
    function cancelDraw() external {
        if (!drawing) revert NoDraw();
        if (block.timestamp < drawStartedAt + DRAW_TIMEOUT) revert TooEarly();
        drawing = false;
        // Once payouts began the winner may already have the jackpot, and nobody can tell. Anything left still joins
        // the next prize, but it is not announced and needs new BNB to start that draw.
        if (cursor == 0) carriedUnits = prizeUnits;
        emit DrawCancelled(round);
        _openRound(round + 1);
    }

    function _filled() internal {
        if (msg.value > 0) emit PotFilled(msg.value);
    }
}
