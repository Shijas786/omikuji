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
  ChevronDown,
  History,
} from "lucide-react";
import {
  type Address,
  type Hex,
  zeroHash,
  formatEther,
  parseUnits,
} from "viem";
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
  const closed = q.data?.rounds.filter((r) => r.finished || r.closed);
  const rounds = closed?.slice(0, limit).map((r) => r.round);
  const history = useQuery({
    queryKey: ["history", c.pot, me, rounds],
    queryFn: () => readFortunes(c.pot, me, rounds!),
    enabled: !!rounds?.length,
    staleTime: Infinity,
  });
  if (!q.error && closed?.length === 0) return null;
  if (q.error || history.error || !history.data)
    return (
      <Status
        error={q.error || history.error}
        retry={q.error ? q.refetch : history.refetch}
      />
    );
  return (
    <>
      {history.data.map((f) => (
        <Link to={roundPath(c, f.round)} key={f.round} className="line">
          <span className="inline">
            <Mail className="gold" />
            {c.symbol} · #{f.round}
          </span>
          <span className="inline gold">
            Open <ArrowUpRight />
          </span>
        </Link>
      ))}
      {closed && closed.length > limit && (
        <button className="secondary" onClick={() => more(limit + 12)}>
          Load older {c.symbol} rounds
        </button>
      )}
    </>
  );
}

function WrappedBalance({ balance }: { balance: bigint }) {
  const { busy, run } = useWallet();
  const [open, show] = useState(false);
  const [amount, edit] = useState("");
  const value =
    /^\d*\.?\d{0,18}$/.test(amount) && /\d/.test(amount)
      ? parseUnits(amount, 18)
      : 0n;
  return (
    <div className="panel padded split wrapped">
      <Stat label="Wrapped BNB">{bnb(balance)} WBNB</Stat>
      <button
        className="secondary"
        disabled={busy}
        onClick={() => {
          edit("");
          show(true);
        }}
      >
        Unwrap to BNB
      </button>
      {open && (
        <Dialog close={() => show(false)}>
          <h2>Unwrap to BNB</h2>
          <p>
            Convert wrapped BNB to spendable BNB at a 1:1 rate. You pay a
            network fee.
          </p>
          <small>Available: {formatEther(balance)} WBNB</small>
          <div className="field">
            <label htmlFor="unwrap">Amount in WBNB</label>
            <div className="inputLine">
              <input
                id="unwrap"
                inputMode="decimal"
                placeholder="0"
                value={amount}
                onChange={(e) => edit(e.target.value.replace(",", "."))}
              />
              <button onClick={() => edit(formatEther(balance))}>Max</button>
            </div>
          </div>
          <button
            className="primary"
            disabled={busy || !value || value > balance}
            onClick={() => {
              show(false);
              void run("Unwrap BNB", (w) => unwrapWbnb(w, value));
            }}
          >
            Confirm unwrap
          </button>
        </Dialog>
      )}
    </div>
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
      {q.data && q.data[2] > 0n && <WrappedBalance balance={q.data[2]} />}
      <details className="panel recovery">
        <summary>
          <History />
          Finish an interrupted cash out
          <ChevronDown />
        </summary>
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
          <div className="field">
            <label htmlFor="request">First cash-out transaction hash</label>
            <input
              id="request"
              name="request"
              spellCheck={false}
              autoComplete="off"
              placeholder="0x…"
              pattern="0x[0-9a-fA-F]{64}"
              required
            />
          </div>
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
                onChange={(e) => edit(e.target.value.replace(",", "."))}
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
          <div className="stack">
            <Balances me={me} key={me} />
          </div>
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
                <div>
                  {q.data.map((c) => (
                    <Fortunes key={c.coin} c={c} me={me} />
                  ))}
                  <p className="emptyHistory">
                    Your fortunes will appear here after a draw.
                  </p>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </>
  );
}
