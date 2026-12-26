import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { parseEther, type Address } from "viem";
import { Rocket, ArrowRight, Check } from "lucide-react";
import { launchOnOpenFour, launchOnFlap, FLAP_MIN_POOL } from "./chain/launch";
import { publicClient } from "./chain/config";
import { useWallet } from "./Wallet";
import { count, coinPath, useCoins, eq } from "./shared";

export function Launch() {
  const { run, wallet, busy } = useWallet();
  const [flap, toggle] = useState(false);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [length, setLength] = useState(600);
  const [tax, setTax] = useState(3);
  const [size, setSize] = useState("100000");
  const [cap, setCap] = useState("1000");
  const [made, setMade] = useState<Address>();
  const listed = useCoins().data?.find((c) => eq(c.coin, made));
  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = await run("Launch", async (w, step) => {
      const form = {
        name: name.trim(),
        symbol,
        taxPercent: tax,
        terms: {
          roundLength: length,
          maxTickets: BigInt(cap),
          ticketSize: parseEther(size),
        },
      };
      if (flap) {
        if (
          (await publicClient.getBalance({ address: w.account.address })) <=
          FLAP_MIN_POOL
        )
          throw Error("Flap requires 1.27 BNB plus network fees.");
        step("Preparing the Flap pool…");
        return launchOnFlap(w, form);
      }
      return launchOnOpenFour(w, form);
    });
    if (result) setMade(result.coin);
  }
  if (made)
    return (
      <section className="empty panel stack">
        <Check />
        <h1>Coin launched</h1>
        <p>
          {name} · {symbol}
        </p>
        {listed ? (
          <Link className="primary" to={coinPath(listed)}>
            View coin
          </Link>
        ) : (
          <p>Waiting for the coin to be listed…</p>
        )}
      </section>
    );
  return (
    <>
      <div className="pageTitle">
        <div>
          <div className="eyebrow">
            <Rocket />
            Launch
          </div>
          <h1>Create a jackpot coin</h1>
        </div>
      </div>
      <form className="columns form" onSubmit={submit}>
        <section className="panel padded stack">
          <h3>Coin details</h3>
          <div className="tabs">
            {["OpenFour", "Flap"].map((v, i) => (
              <button
                key={v}
                type="button"
                aria-pressed={flap === !!i}
                onClick={() => {
                  toggle(!!i);
                  setTax(3);
                }}
              >
                {v}
              </button>
            ))}
          </div>
          {flap && (
            <p className="gold">
              Flap needs 1.27 test BNB plus network fees. The pool keeps the
              1.27 BNB.
            </p>
          )}
          <div className="pair">
            <label>
              Coin name
              <input
                required
                value={name}
                placeholder="Coin name"
                maxLength={32}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Symbol
              <input
                required
                pattern="[A-Z0-9]+"
                placeholder="TICKER"
                value={symbol}
                maxLength={10}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              />
            </label>
          </div>
          <div className="rule" />
          <h3>Jackpot rules</h3>
          <div className="pair">
            <label>
              Trading tax
              <select
                value={tax}
                disabled={flap}
                onChange={(e) => setTax(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5].map((t) => (
                  <option value={t} key={t}>
                    {t}%
                  </option>
                ))}
              </select>
            </label>
            <label>
              Round length
              <select
                value={length}
                onChange={(e) => setLength(Number(e.target.value))}
              >
                {[300, 600, 1800, 3600, 86400].map((n) => (
                  <option value={n} key={n}>
                    {n < 3600
                      ? n / 60 + " minutes"
                      : n === 3600
                        ? "1 hour"
                        : "1 day"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Coins per ticket
              <input
                required
                type="number"
                min="1"
                max={flap ? 10000000 : 100000000}
                value={size}
                onChange={(e) => setSize(e.target.value)}
              />
            </label>
            <label>
              Ticket limit per wallet
              <input
                required
                type="number"
                min="1"
                max="1000000"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            </label>
          </div>
        </section>
        <section className="panel padded stack summary">
          <div className="art">
            <img src="/crane.svg" alt="" />
          </div>
          <h2>{name || "Your coin"}</h2>
          <p>
            {tax}% of each trade goes to the jackpot{flap ? " for 30 days" : ""}
            . At least three players must lock coins to draw.
          </p>
          <div>
            <div className="line">
              Platform<strong>{flap ? "Flap" : "OpenFour"}</strong>
            </div>
            <div className="line">
              Supply<strong>{flap ? "1" : "10"} billion</strong>
            </div>
            <div className="line">
              Minimum lock
              <strong>
                {count(Math.max(flap ? 100000 : 1000000, Number(size)))}{" "}
                {symbol}
              </strong>
            </div>
          </div>
          <small>
            {flap
              ? "1.27 BNB for the pool, plus network fees."
              : "Only network fees are needed to launch."}{" "}
            These rules can’t be edited here later.
          </small>
          <button
            className="primary wide"
            disabled={busy || (!!name && !name.trim())}
          >
            {busy ? "Working…" : wallet ? "Launch coin" : "Connect wallet"}
            <ArrowRight />
          </button>
        </section>
      </form>
    </>
  );
}
