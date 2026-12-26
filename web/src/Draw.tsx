import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  LockKeyhole,
  MailOpen,
  ShieldCheck,
  Sparkles,
  Ticket,
} from "lucide-react";
import { type CoinDetail } from "./chain/api";
import { readFortunes, startDraw, payNext, cancelDraw } from "./chain/actions";
import { getZama } from "./chain/zama";
import {
  Time,
  Stat,
  count,
  units,
  pot,
  jackpot,
  Scene,
  roundPath,
  coinPath,
  proofPath,
  useNow,
  Status,
} from "./shared";
import { useWallet } from "./Wallet";

function Open({ c, r }: { c: CoinDetail; r: number }) {
  const { wallet, connect, run, busy } = useWallet();
  const me = wallet?.account.address;
  const fortune = useQuery({
    queryKey: ["fortune", me, c.pot, r],
    queryFn: async () => (await readFortunes(c.pot, me!, [r]))[0] ?? null,
    enabled: !!me,
  });
  const [result, set] = useState<bigint>();
  async function open() {
    const f = fortune.data;
    if (!f) return;
    await run("Opening fortune", async (w, step) => {
      const zama = await getZama();
      step("Reading your sealed payout…");
      const value = (await zama.open(w, [f.handle]))[f.handle];
      if (value === undefined)
        throw Error("Your payout is not ready yet. Try again shortly.");
      set(value);
      return {};
    });
  }
  if (result !== undefined)
    return (
      <div className="reveal">
        <div className="slip">
          <div className="crease top">
            <img src="/crane.svg" alt="" />
            <small>OMIKUJI · #{r}</small>
          </div>
          <div className="slipBody">
            <h2>{result ? "You won!" : "No prize this round"}</h2>
            <strong>{units(result)} BNB</strong>
          </div>
          <div className="crease bottom">
            <p>
              {result
                ? "Your prize is in your sealed balance."
                : "This fortune didn’t hold the jackpot."}
            </p>
            <small className="inline">
              <LockKeyhole />
              Only visible to you
            </small>
          </div>
        </div>
        <Link className="primary" to={result ? "/wallet" : coinPath(c)}>
          {result ? "My wallet" : "View tickets"}
          <ArrowRight />
        </Link>
      </div>
    );
  return (
    <>
      <Scene />
      <div className="openAction">
        {!me ? (
          <button className="primary" onClick={connect}>
            Connect to open <ArrowRight />
          </button>
        ) : fortune.error || fortune.data === undefined ? (
          <Status error={fortune.error} retry={fortune.refetch} />
        ) : !fortune.data ? (
          <div className="tag">No fortune for this wallet</div>
        ) : (
          <button className="primary" disabled={busy} onClick={open}>
            <MailOpen />
            Open my fortune
          </button>
        )}
      </div>
    </>
  );
}

export function Draw({ c, selector }: { c: CoinDetail; selector: ReactNode }) {
  const { round } = useParams();
  const navigate = useNavigate();
  const now = useNow();
  const { run, wallet, busy } = useWallet();
  const s = c.state;
  const r = Number(round ?? s.round);
  const record = c.rounds.find((d) => d.round === r);
  const finished = record?.finished;
  const cancelled = !finished && record?.closed;
  const drawing = !!record && !record.closed && !finished;
  const due = Number(s.roundEndsAt) <= now;
  const ready = due && s.playerCount >= 3n && pot(c) > 0n && s.totalWeight > 0n;
  const showStart =
    ready && (pot(c) < 100n || now > Number(s.roundEndsAt) + 30);
  const seats = record?.players ?? s.playerCount;
  useEffect(() => {
    if (!round) navigate(roundPath(c, r), { replace: true });
  }, [c, r, round, navigate]);
  if (!record && r !== Number(s.round))
    return (
      <Status>
        Round not found. <Link to={roundPath(c)}>See live draw</Link>
      </Status>
    );
  return (
    <>
      <div className="pageTitle">
        <div>
          <div className="eyebrow">
            <Sparkles />
            Private draw
          </div>
          <h1>Round #{r}</h1>
        </div>
        {selector}
      </div>
      <div className="panel draw">
        <div className="visual">
          {finished || cancelled ? (
            <Open key={c.coin + r + wallet?.account.address} c={c} r={r} />
          ) : (
            <Scene />
          )}
        </div>
        <div className="drawCopy stack">
          <h2>
            {finished
              ? "Fortunes delivered"
              : cancelled
                ? "Draw cancelled"
                : drawing
                  ? "Sending fortunes"
                  : ready
                    ? "Ready to draw"
                    : "Waiting for the draw"}
          </h2>
          <div className="split">
            <Stat label={c.symbol + " jackpot"}>
              <span className="gold">
                {record ? units(record.prizeUnits) : jackpot(c)} BNB
              </span>
            </Stat>
            <Stat label={record ? "Players" : "Next draw"}>
              {record ? count(seats) : <Time c={c} />}
            </Stat>
          </div>
          <ol className="progress">
            {[
              "Lock coins for tickets",
              "Pick a winner in secret",
              "Send sealed fortunes",
            ].map((step, i) => (
              <li
                className={
                  finished || (drawing && i < 2)
                    ? "done"
                    : i === (drawing ? 2 : ready ? 1 : 0) && !cancelled
                      ? "active"
                      : ""
                }
                key={step}
              >
                <span>
                  {finished || (drawing && i < 2) ? <Check /> : i + 1}
                </span>
                <div>
                  {step}
                  {i === 0 && (
                    <small>
                      {count(seats)} players
                      {!record
                        ? " · " + count(s.totalTickets) + " tickets"
                        : ""}
                    </small>
                  )}
                  {i === 2 && (drawing || finished) && (
                    <small>
                      {count(finished ? seats : s.cursor)} of {count(seats)}{" "}
                      sent
                    </small>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <p>
            {cancelled
              ? "The draw stopped early. If you received a fortune, you can still open it."
              : record
                ? "All payouts look the same. One holds the jackpot, the rest hold zero. Only you can open yours."
                : s.playerCount < 3n
                  ? "At least three players must lock coins before the draw."
                  : !pot(c)
                    ? "Waiting for trades to build a prize of at least 0.000001 BNB."
                    : showStart
                      ? "You can start the draw now. Your wallet pays the network fee."
                      : "Leave your coins locked to stay in. This page updates as the draw happens."}
          </p>
          {record ? (
            <Link className="inline gold" to={proofPath(c, r)}>
              <ShieldCheck />
              View round proof
              <ArrowRight />
            </Link>
          ) : showStart ? (
            <button
              className="primary"
              disabled={busy}
              onClick={() => run("Start draw", (w) => startDraw(w, c.pot))}
            >
              {wallet ? "Start draw" : "Connect to start draw"}
            </button>
          ) : (
            <Link className="secondary" to={coinPath(c)}>
              <Ticket />
              View tickets
            </Link>
          )}
          {drawing && now > Number(record.startedAt) + 60 && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => run("Send payouts", (w) => payNext(w, c.pot))}
            >
              Send next payouts
            </button>
          )}
          {drawing && now >= Number(record.startedAt) + 86400 && (
            <button
              disabled={busy}
              onClick={() =>
                run("Cancel stalled draw", (w) => cancelDraw(w, c.pot))
              }
            >
              Cancel stalled draw
            </button>
          )}
          {record && record.round !== Number(s.round) && (
            <Link to={roundPath(c)}>See live round →</Link>
          )}
        </div>
      </div>
    </>
  );
}
