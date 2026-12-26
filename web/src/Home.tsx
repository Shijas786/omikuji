import { Link } from "react-router-dom";
import { formatEther } from "viem";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  Ticket,
  Coins as Money,
  MailOpen,
  Radio,
  Plus,
  ChartNoAxesCombined,
} from "lucide-react";
import { getActivity, type Coin } from "./chain/api";
import { txUrl } from "./chain/config";
import {
  useCoins,
  Empty,
  Stat,
  Status,
  Avatar,
  Identity,
  Time,
  jackpot,
  jackpotWei,
  Scene,
  bnb,
  short,
  count,
  coinPath,
  roundPath,
} from "./shared";

function Hero({ c }: { c: Coin }) {
  const exact = formatEther(jackpotWei(c));
  const amount = Number(exact).toLocaleString("en-US", {
    maximumSignificantDigits: 3,
  });
  return (
    <section className="hero panel">
      <Scene />
      <div className="heroCopy">
        <Link to={coinPath(c)} className="inline heroCoin">
          <Avatar c={c} />
          {c.name}
          <span className="muted">{c.symbol}</span>
          <span className="tag">Round #{String(c.state.round)}</span>
        </Link>
        <div className="eyebrow">
          <i className="live" />
          Live jackpot
        </div>
        <h1
          key={amount}
          className={amount.length > 8 ? "amount compact" : "amount"}
          title={exact + " BNB"}
        >
          {amount}
          <span>BNB</span>
        </h1>
        <p>Every trade fills it. One holder wins in secret.</p>
        <Link to={roundPath(c)} className="countdown">
          <span className="muted">
            {!c.state.drawing && Number(c.state.roundEndsAt) * 1000 > Date.now()
              ? "Next draw in"
              : "Next draw"}
          </span>
          <Time c={c} />
          <span className="players">
            <Users />
            {count(c.state.playerCount)} players
          </span>
        </Link>
        <Link className="primary" to={coinPath(c)}>
          <Ticket />
          Get tickets
          <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
function Feed() {
  const q = useQuery({
    queryKey: ["activity"],
    queryFn: getActivity,
    refetchInterval: 6000,
  });
  return (
    <section className="feed panel">
      <div className="feedLabel inline">
        <Radio />
        Live activity
      </div>
      {q.error ? (
        <Status error={q.error} retry={q.refetch} />
      ) : !q.data ? (
        <Status />
      ) : !q.data.length ? (
        <Status>Waiting for the first trade</Status>
      ) : (
        <div className="ticker">
          {q.data.slice(0, 16).map((a) => (
            <a
              href={txUrl(a.tx)}
              className="event"
              target="_blank"
              rel="noreferrer"
              key={a.tx + a.index}
            >
              {"trader" in a ? (
                <>
                  <span className={a.side === "buy" ? "mint" : "coral"}>
                    {a.side === "buy" ? <ArrowDownLeft /> : <ArrowUpRight />}
                    {short(a.trader)}
                  </span>
                  {a.side === "buy" ? "bought" : "sold"} {a.symbol} ·{" "}
                  {bnb(a.bnb)} BNB
                </>
              ) : (
                <>
                  <span className="gold">
                    <Plus />
                    {bnb(a.bnb)} BNB
                  </span>
                  to {a.symbol} jackpot
                </>
              )}
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
export function Home() {
  const q = useCoins();
  const first = q.data?.[0];
  return (
    <>
      {q.error ? (
        <Status error={q.error} retry={q.refetch} />
      ) : first ? (
        <Hero c={first} />
      ) : q.data ? (
        <Empty />
      ) : (
        <Status />
      )}
      <Feed />
      <section className="guide">
        <h2>How it works</h2>
        <div className="steps">
          {[
            [
              Money,
              "Trade a coin",
              "A share of each buy and sell goes into that coin’s jackpot.",
            ],
            [
              Ticket,
              "Lock for tickets",
              "Lock your coins to enter. The longer you stay in, the better your odds.",
            ],
            [
              MailOpen,
              "Open your fortune",
              "Everyone gets a sealed payout. Only you can see if yours holds the prize.",
            ],
          ].map(([Icon, title, desc], i) => (
            <article key={i}>
              <div className="stepIcon">
                <Icon />
              </div>
              <div>
                <h3>{String(title)}</h3>
                <p>{String(desc)}</p>
              </div>
              <b>0{i + 1}</b>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
export function Coins() {
  const q = useCoins();
  return (
    <>
      <div className="pageTitle">
        <div>
          <div className="eyebrow">
            <ChartNoAxesCombined />
            Markets
          </div>
          <h1>Jackpot coins</h1>
        </div>
        <Link className="primary" to="/launch">
          <Plus />
          Launch coin
        </Link>
      </div>
      {!q.data || q.error ? (
        <Status error={q.error} retry={q.refetch} />
      ) : q.data.length === 0 ? (
        <Empty />
      ) : (
        <div className="list">
          {q.data.map((c) => (
            <Link key={c.coin} className="panel marketRow" to={coinPath(c)}>
              <Identity c={c} />
              <Stat label="Jackpot">
                <span className="gold">{jackpot(c)} BNB</span>
              </Stat>
              <Stat label="Next draw">
                <Time c={c} />
              </Stat>
              <Stat label="Players">{count(c.state.playerCount)}</Stat>
              <ArrowUpRight />
            </Link>
          ))}
        </div>
      )}
      <Feed />
    </>
  );
}
