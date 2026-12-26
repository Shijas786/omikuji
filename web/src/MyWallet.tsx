import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Eye,
  ArrowUpRight,
  LockKeyhole,
  WalletMinimal,
  Mail,
  Ticket,
  LogOut,
} from "lucide-react";
import { type Address, type Hex, zeroHash, parseUnits } from "viem";
import { type Coin } from "./chain/api";
import {
  readSealedBalance,
  readFortunes,
  cashOut,
  finishCashOut,
  unwrapWbnb,
} from "./chain/actions";
import { addressUrl, config, publicClient } from "./chain/config";
import { erc20Abi } from "./chain/abi";
import { getZama } from "./chain/zama";
import { useWallet, Dialog } from "./Wallet";
import {
  useCoins,
  useCoin,
  usePosition,
  Status,
  Stat,
  short,
  units,
  count,
  percent,
  bnb,
  coinPath,
  roundPath,
  Identity,
} from "./shared";

function Position({ c, me }: { c: Coin; me: Address }) {
  const q = usePosition(c, me);
  const p = q.data;
  if (!p || q.error) return <Status error={q.error} retry={q.refetch} />;
  if (!p.locked && !p.coins)
    return (
      <div className="line">
        <span>No {c.symbol} tickets</span>
        <Link className="gold" to={coinPath(c)}>
          Get tickets →
        </Link>
      </div>
    );
  return (
    <div className="holding stack">
      <Link className="split" to={coinPath(c)}>
        <Identity c={c} />
        <ArrowUpRight />
      </Link>
      <div className="split">
        <Stat label="Tickets">{count(p.tickets)}</Stat>
        <Stat label="Odds">{percent(p.odds)}</Stat>
        <Link className="gold" to={roundPath(c)}>
          Watch draw →
        </Link>
      </div>
    </div>
  );
}

function Fortunes({ c, me }: { c: Coin; me: Address }) {
  const q = useCoin(c.coin, 15000);
  const [limit, more] = useState(12);
  const rounds = q.data?.rounds
    .filter((r) => r.finished || r.closed)
    .map((r) => r.round)
    .slice(0, limit);
  const history = useQuery({
    queryKey: ["history", c.pot, me, rounds],
    queryFn: () => readFortunes(c.pot, me, rounds!),
    enabled: !!rounds,
    staleTime: Infinity,
  });
  if (q.error || history.error || !history.data)
    return (
      <Status
        error={q.error || history.error}
        retry={q.error ? q.refetch : history.refetch}
      />
    );
  return (
    <>
      {!history.data.length ? (
        <p>
          No fortunes in the last {rounds?.length || 0} closed {c.symbol}{" "}
          rounds.
        </p>
      ) : (
        history.data.map((f) => (
          <Link to={roundPath(c, f.round)} key={f.round} className="line">
            <span className="inline">
              <Mail className="gold" />
              {c.symbol} · #{f.round}
            </span>
            <span className="inline gold">
              Open <ArrowUpRight />
            </span>
          </Link>
        ))
      )}
      {q.data!.rounds.length > limit && (
        <button onClick={() => more(limit + 12)}>Load older rounds</button>
      )}
    </>
  );
}

function Balances({ me }: { me: Address }) {
  const { guest, run, busy } = useWallet();
  const q = useQuery({
    queryKey: ["balances", me],
    queryFn: async () =>
      Promise.all([
        publicClient.getBalance({ address: me }),
        readSealedBalance(me),
        publicClient.readContract({
          address: config.openFour.wbnb,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [me],
        }),
      ]),
    refetchInterval: 12000,
  });
  const [opened, set] = useState<{ handle: string; value: bigint }>();
  const [amount, edit] = useState("");
  const [modal, show] = useState(false);
  const handle = q.data?.[1];
  const sealed =
    handle === zeroHash
      ? 0n
      : handle && opened?.handle === handle
        ? opened.value
        : undefined;
  const value =
    /^\d*\.?\d{0,6}$/.test(amount) && /\d/.test(amount)
      ? parseUnits(amount, 6)
      : 0n;
  async function reveal() {
    if (!handle) return;
    await run("Opening balance", async (w) => {
      const value = (await (await getZama()).open(w, [handle]))[handle];
      if (value === undefined) throw Error("Could not read your balance yet.");
      set({ handle, value });
      return {};
    });
  }
  async function withdraw() {
    show(false);
    const tx = await run("Cash out", async (w, step) =>
      cashOut(w, await getZama(), value, (s) =>
        step(
          {
            encrypt: "Preparing the amount…",
            request: "Requesting cash out…",
            reveal: "Publishing the amount…",
            finish: "Receiving WBNB…",
          }[s],
        ),
      ),
    );
    if (tx) {
      set(undefined);
      edit("");
    }
  }
  return (
    <>
      <section className="panel padded balance">
        <div className="stack">
          <h3>
            <WalletMinimal />
            {guest ? "Guest wallet" : "Connected wallet"}
          </h3>
          <a
            className="inline muted"
            href={addressUrl(me)}
            target="_blank"
            rel="noreferrer"
          >
            {short(me)}
            <ArrowUpRight />
          </a>
          {guest && <small>Test wallet stored in this browser.</small>}
        </div>
        {q.error ? (
          <Status error={q.error} retry={q.refetch} />
        ) : (
          <>
            <Stat label="Available">
              {q.data ? bnb(q.data[0]) + " BNB" : "…"}
            </Stat>
            <Stat label="Sealed balance">
              <LockKeyhole />
              {sealed === undefined ? "Hidden" : units(sealed) + " BNB"}
            </Stat>
            {sealed === undefined ? (
              <button
                disabled={!handle || busy}
                className="secondary"
                onClick={reveal}
              >
                <Eye />
                Reveal
              </button>
            ) : (
              <button
                disabled={!sealed || busy}
                className="primary"
                onClick={() => show(true)}
              >
                Cash out
              </button>
            )}
          </>
        )}
      </section>
      {q.data && q.data[2] > 0n && (
        <div className="panel padded split">
          <Stat label="Wrapped BNB">{bnb(q.data[2])} WBNB</Stat>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => run("Unwrap BNB", (w) => unwrapWbnb(w, q.data[2]))}
          >
            Unwrap to BNB
          </button>
        </div>
      )}
      <details className="panel padded">
        <summary>Finish an interrupted cash out</summary>
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const hash = String(
              new FormData(form).get("request"),
            ).trim() as Hex;
            const done = await run("Finish cash out", async (w, step) => {
              const receipt = await publicClient.getTransactionReceipt({
                hash,
              });
              return finishCashOut(w, await getZama(), receipt, (phase) =>
                step(
                  phase === "reveal"
                    ? "Publishing the amount…"
                    : "Receiving WBNB…",
                ),
              );
            });
            if (done) form.reset();
          }}
        >
          <p>
            If the first transaction went through, paste its hash from{" "}
            <a
              className="gold"
              href={addressUrl(me)}
              target="_blank"
              rel="noreferrer"
            >
              your wallet history
            </a>
            . This publishes the amount and may identify the winner. It does not
            take another payment from your sealed balance.
          </p>
          <label>
            First cash-out transaction hash
            <input
              name="request"
              placeholder="0x…"
              pattern="0x[0-9a-fA-F]{64}"
              required
            />
          </label>
          <button className="secondary" disabled={busy}>
            Publish amount and finish
          </button>
        </form>
      </details>
      {modal && (
        <Dialog close={() => show(false)}>
          <h2>Cash out</h2>
          <p className="gold">
            Cashing out publishes the amount and can point to the winner. Taking
            a smaller amount or waiting can reduce this risk.
          </p>
          <small>
            You’ll receive wrapped BNB (WBNB) in two transactions. Keep this
            page open until both finish.
          </small>
          <div className="field">
            <label htmlFor="cash">Amount in BNB</label>
            <div className="inputLine">
              <input
                id="cash"
                inputMode="decimal"
                placeholder="0"
                value={amount}
                onChange={(e) => edit(e.target.value)}
              />
              <button onClick={() => edit(units(sealed ?? 0n))}>Max</button>
            </div>
          </div>
          <button
            className="primary"
            disabled={busy || !value || !sealed || value > sealed}
            onClick={withdraw}
          >
            Publish amount and cash out
          </button>
        </Dialog>
      )}
    </>
  );
}

export function MyWallet() {
  const { wallet, connect, disconnect, busy } = useWallet();
  const me = wallet?.account.address;
  const q = useCoins();
  return (
    <>
      <div className="pageTitle">
        <h1>My wallet</h1>
        {me && (
          <button className="secondary" disabled={busy} onClick={disconnect}>
            <LogOut />
            Disconnect
          </button>
        )}
      </div>
      {!me ? (
        <section className="panel empty stack">
          <WalletMinimal />
          <h2>Your tickets and fortunes</h2>
          <p>Use a guest wallet or connect your own to see them here.</p>
          <button className="primary" onClick={connect}>
            Connect wallet
          </button>
        </section>
      ) : (
        <>
          <Balances me={me} key={me} />
          {q.error || !q.data ? (
            <Status error={q.error} retry={q.refetch} />
          ) : (
            <div className="twins">
              <section className="panel padded">
                <h3>
                  <Ticket />
                  My tickets
                </h3>
                {q.data.map((c) => (
                  <Position key={c.coin} c={c} me={me} />
                ))}
              </section>
              <section className="panel padded">
                <h3>
                  <Mail />
                  Past fortunes
                </h3>
                {q.data.map((c) => (
                  <Fortunes key={c.coin} c={c} me={me} />
                ))}
              </section>
            </div>
          )}
        </>
      )}
    </>
  );
}
