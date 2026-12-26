import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AreaChart,
  ArrowUpRight,
  ArrowRight,
  Ticket,
  LockKeyhole,
  History,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { formatEther, parseEther, zeroAddress } from "viem";
import { type CoinDetail, type Trade } from "./chain/api";
import { addressUrl } from "./chain/config";
import { buy, sell, lock, unlock, quoteBuy, quoteSell } from "./chain/actions";
import { useWallet } from "./Wallet";
import {
  Avatar,
  Time,
  Tx,
  Stat,
  short,
  Status,
  usePosition,
  jackpot,
  units,
  coins,
  bnb,
  count,
  percent,
  venue,
  roundPath,
  proofPath,
} from "./shared";

function Chart({ c }: { c: CoinDetail }) {
  const trades = c.trades.slice().reverse();
  const [hover, setHover] = useState<Trade>();
  const latest = hover || trades.at(-1);
  const prices = trades.map((t) => Number(t.price));
  const lo = Math.min(...prices),
    hi = Math.max(...prices);
  const pts = prices.map((p, i) => [
    prices.length === 1 ? 250 : (i * 500) / (prices.length - 1),
    hi === lo ? 86 : 155 - (138 * (p - lo)) / (hi - lo),
  ]);
  const path = "M" + pts.map((p) => p.join(",")).join(" L");
  const current = hover
    ? trades.findIndex((t) => t.tx === hover.tx && t.index === hover.index)
    : -1;
  const [x, y] = pts[current < 0 ? pts.length - 1 : current] || [];
  const change =
    prices.length > 1 && prices[0]
      ? (prices.at(-1)! / prices[0] - 1) * 100
      : null;
  return (
    <section className="panel padded chart">
      <div className="split">
        <span className="inline muted">
          <AreaChart />
          Price per 1M {c.symbol}
        </span>
        {change !== null && (
          <span className={change >= 0 ? "mint" : "coral"}>
            {change > 0 ? "+" : ""}
            {change.toFixed(2)}%
          </span>
        )}
      </div>
      {!latest ? (
        <Status>No trades yet</Status>
      ) : (
        <>
          <h2>{bnb(latest.price * 1000000n)} BNB</h2>
          <svg
            className="graph"
            viewBox="-6 0 512 178"
            role="img"
            aria-label="Price after each trade, oldest first"
            onPointerLeave={() => setHover(undefined)}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setHover(
                trades[
                  Math.round(
                    ((e.clientX - r.left) / r.width) * (trades.length - 1),
                  )
                ],
              );
            }}
          >
            <defs>
              <linearGradient id="area" x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".28" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[20, 65, 110, 155].map((i) => (
              <path
                key={i}
                d={"M0 " + i + "h500"}
                stroke="#ffffff22"
                strokeDasharray="4 4"
              />
            ))}
            <path d={path + " L500 178 L0 178 Z"} fill="url(#area)" />
            <path
              d={path}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d={"M" + x + " 0V178"}
              stroke="currentColor"
              opacity=".35"
              strokeDasharray="3 3"
            />
            <circle
              cx={x}
              cy={y}
              r="4.5"
              fill="currentColor"
              stroke="#241f13"
              strokeWidth="2"
            />
          </svg>
          <div className="split">
            <small>Last {prices.length} trades</small>
            <Tx hash={latest.tx}>Block {count(latest.block)}</Tx>
          </div>
        </>
      )}
    </section>
  );
}

const modes = ["Buy", "Sell", "Lock", "Unlock"] as const;
function TradeBox({ c }: { c: CoinDetail }) {
  const { wallet, run, busy } = useWallet();
  const address = wallet?.account.address;
  const position = usePosition(c, address);
  const p = position.data;
  const [mode, set] = useState<(typeof modes)[number]>("Buy");
  const [amount, edit] = useState("0.001");
  const isBuy = mode === "Buy",
    isTrade = isBuy || mode === "Sell",
    isUnlock = mode === "Unlock";
  const balance = isBuy ? p?.bnb : isUnlock ? p?.locked : p?.coins;
  const symbol = isBuy ? "BNB" : c.symbol;
  const value = isUnlock
    ? (balance ?? 0n)
    : /^\d*\.?\d{0,18}$/.test(amount) && /[0-9]/.test(amount)
      ? parseEther(amount)
      : 0n;
  const [delayed, delay] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => delay(value), 320);
    return () => clearTimeout(t);
  }, [value]);
  const quote = useQuery({
    queryKey: ["quote", mode, c.coin, address, String(delayed)],
    queryFn: () =>
      (isBuy ? quoteBuy : quoteSell)(
        c.platform,
        c.coin,
        address ?? zeroAddress,
        delayed,
        c.createdAt,
      ),
    enabled: delayed > 0n && isTrade && delayed === value,
    retry: false,
    refetchInterval: 15000,
  });
  const below = mode === "Lock" && value + (p?.locked ?? 0n) < c.state.minLock;
  const frozen = !isTrade && c.state.drawing;
  const warning = frozen
    ? "Locks are frozen until the draw finishes."
    : !wallet
      ? null
      : position.error
        ? "Could not read your balance."
        : !p
          ? "Checking balance…"
          : !value
            ? isUnlock
              ? "Nothing locked yet."
              : null
            : value > balance!
              ? "Not enough " + symbol + "."
              : below
                ? "Below the minimum lock."
                : isBuy && value >= p.bnb
                  ? "Leave some BNB for network fees."
                  : null;
  function tab(next: typeof mode) {
    set(next);
    edit(
      next === "Buy"
        ? "0.001"
        : next === "Lock" && p?.coins
          ? formatEther(p.coins)
          : "",
    );
  }
  const submit = async () => {
    const tx = await run(mode, async (w) => {
      if (isBuy) return buy(w, c.platform, c.coin, value, 300, quote.data);
      if (mode === "Sell")
        return sell(w, c.platform, c.coin, value, 300, quote.data);
      if (mode === "Lock") return lock(w, c.coin, c.pot, value);
      return unlock(w, c.pot);
    });
    if (tx) {
      const result = await position.refetch();
      if (isBuy) {
        set("Lock");
        edit(result.data?.coins ? formatEther(result.data.coins) : "");
      } else tab("Buy");
    }
  };
  return (
    <section className="panel padded tradeBox">
      <div className="tabs">
        {modes.map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            disabled={busy}
            onClick={() => tab(m)}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="field">
        <div className="split">
          <label htmlFor="amount">{isUnlock ? "Return all" : "Amount"}</label>
          {balance !== undefined && (
            <small>
              {isUnlock ? "Locked" : "Available"}:{" "}
              {isBuy ? bnb(balance) : coins(balance)}
            </small>
          )}
        </div>
        <div className="inputLine">
          <input
            id="amount"
            autoComplete="off"
            inputMode="decimal"
            disabled={busy || isUnlock}
            value={isUnlock ? formatEther(value) : amount}
            placeholder="0"
            onChange={(e) => {
              if (/^\d*\.?\d{0,18}$/.test(e.target.value)) edit(e.target.value);
            }}
          />
          <strong>{symbol}</strong>
        </div>
        {!isUnlock && (
          <div className="quick">
            {isBuy
              ? ["0.0005", "0.001", "0.002"].map((x) => (
                  <button key={x} onClick={() => edit(x)}>
                    {x}
                  </button>
                ))
              : [25, 50, 100].map((n) => (
                  <button
                    key={n}
                    disabled={!balance}
                    onClick={() =>
                      edit(formatEther((balance! * BigInt(n)) / 100n))
                    }
                  >
                    {n === 100 ? "Max" : n + "%"}
                  </button>
                ))}
          </div>
        )}
      </div>
      {isTrade ? (
        <>
          <div className="split">
            <small>Estimated return</small>
            <strong>
              {!value
                ? "—"
                : delayed !== value
                  ? "…"
                  : quote.error
                    ? "No quote"
                    : quote.data === undefined
                      ? "…"
                      : isBuy
                        ? coins(quote.data)
                        : bnb(quote.data)}{" "}
              {isBuy ? c.symbol : "BNB"}
            </strong>
          </div>
          <small>
            Includes any trading tax. The trade stops if the price moves against
            you by more than 3%.
          </small>
        </>
      ) : isUnlock ? (
        <p>Unlocking removes all your tickets and your chance in this round.</p>
      ) : (
        <>
          <div className="split">
            <small>Minimum lock</small>
            {coins(c.state.minLock)} {c.symbol}
          </div>
          <small>
            Every {coins(c.state.ticketSize)} coins earns a ticket, up to{" "}
            {count(c.state.maxTickets)}. Your lock stays in future rounds until
            you unlock.
          </small>
        </>
      )}
      {(mode === "Lock" || mode === "Sell") && (
        <small>
          The first time, you also approve unlimited spending of this coin by
          the {mode === "Lock" ? "jackpot" : "exchange"}.
        </small>
      )}
      {warning && <small role="alert">{warning}</small>}
      <button
        className="primary wide"
        disabled={
          busy ||
          !!(
            wallet &&
            (warning ||
              !value ||
              (isTrade && (quote.error || !quote.data || delayed !== value)))
          )
        }
        onClick={submit}
      >
        {!wallet ? "Connect wallet" : busy ? "Working…" : mode + " " + c.symbol}
        <ArrowRight />
      </button>
      <div className="rule" />
      <div className="split">
        <Stat label="Your tickets">
          <Ticket />
          {p ? count(p.tickets) : "—"}
        </Stat>
        <Stat label="Your odds">{p ? percent(p.odds) : "—"}</Stat>
      </div>
      <small className="inline">
        <LockKeyhole />
        {p ? coins(p.locked) : "—"} {c.symbol} locked
      </small>
      {p && p.tickets > 0n && (
        <Link className="gold inline" to={roundPath(c)}>
          Watch the draw <ArrowRight />
        </Link>
      )}
    </section>
  );
}
export function Market({ c }: { c: CoinDetail }) {
  return (
    <>
      <div className="pageTitle">
        <div className="inline marketTitle">
          <Avatar c={c} />
          <div>
            <h1>{c.name}</h1>
            <a
              className="muted inline"
              href={addressUrl(c.coin)}
              target="_blank"
              rel="noreferrer"
            >
              {c.symbol} · {venue(c)} · {short(c.coin)}
              <ArrowUpRight />
            </a>
          </div>
        </div>
      </div>
      <div className="columns">
        <div className="stack">
          <Link className="panel padded roundBanner" to={roundPath(c)}>
            <Stat label={"Round #" + c.state.round + " jackpot"}>
              <span className="gold">{jackpot(c)} BNB</span>
            </Stat>
            <Stat label="Next draw">
              <Time c={c} />
            </Stat>
            <Stat label="Players">{count(c.state.playerCount)}</Stat>
            <ArrowUpRight />
          </Link>
          <Chart c={c} />
        </div>
        <TradeBox c={c} />
      </div>
      <div className="twins">
        <section className="panel padded">
          <h3>
            <History />
            Past rounds
          </h3>
          {c.rounds.filter((r) => r.finished || r.closed).length ? (
            c.rounds
              .filter((r) => r.finished || r.closed)
              .map((r) => (
                <div className="line" key={r.round}>
                  <Link to={roundPath(c, r.round)}>Round #{r.round}</Link>
                  <span>
                    {r.finished ? units(r.prizeUnits) + " BNB" : "Cancelled"}
                  </span>
                  <Link to={proofPath(c, r.round)} className="gold">
                    Proof ↗
                  </Link>
                </div>
              ))
          ) : (
            <Status>No completed draws yet</Status>
          )}
        </section>
        <section className="panel padded">
          <h3>Recent trades</h3>
          {c.trades.length ? (
            c.trades.slice(0, 12).map((t) => (
              <div key={t.tx + t.index} className="line">
                <span className={t.side === "buy" ? "mint" : "coral"}>
                  {t.side === "buy" ? "Buy" : "Sell"}
                </span>
                <span>{bnb(t.bnb)} BNB</span>
                <Tx hash={t.tx} />
              </div>
            ))
          ) : (
            <Status>Waiting for the first trade</Status>
          )}
        </section>
      </div>
    </>
  );
}
