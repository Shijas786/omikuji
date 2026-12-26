import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { parseAbi } from "viem";
import { ShieldCheck, Eye, LockKeyhole, ArrowUpRight } from "lucide-react";
import { type CoinDetail, type Round } from "./chain/api";
import { addressUrl, publicClient } from "./chain/config";
import {
  Stat,
  Tx,
  short,
  percent,
  count,
  units,
  jackpot,
  roundPath,
  Status,
} from "./shared";

const reads = parseAbi([
  "function players(uint256) view returns(address)",
  "function weightOf(address) view returns(uint128)",
  "function totalWeight() view returns(uint128)",
]);
async function readOdds(
  c: CoinDetail,
  record: Round | undefined,
  page: number,
) {
  const size = 20;
  const blockNumber = record?.startTx
    ? (await publicClient.getTransactionReceipt({ hash: record.startTx }))
        .blockNumber
    : await publicClient.getBlockNumber();
  const contract = { address: c.pot, abi: reads };
  const length = Math.min(
    size,
    Number(record?.players ?? c.state.playerCount) - page * size,
  );
  const players = await publicClient.multicall({
    blockNumber,
    allowFailure: false,
    contracts: Array.from({ length }, (_, i) => ({
      ...contract,
      functionName: "players" as const,
      args: [BigInt(i + page * size)] as const,
    })),
  });
  const [total, weights] = await Promise.all([
    publicClient.readContract({
      ...contract,
      blockNumber,
      functionName: "totalWeight",
    }),
    publicClient.multicall({
      blockNumber,
      allowFailure: false,
      contracts: players.map((p) => ({
        ...contract,
        functionName: "weightOf" as const,
        args: [p] as const,
      })),
    }),
  ]);
  if (record && total !== record.weight)
    throw Error("Weight does not match the draw");
  return players.map((address, i) => ({
    address,
    weight: weights[i],
    chance: total ? Number(weights[i]) / Number(total) : 0,
  }));
}

function Odds({ c, record }: { c: CoinDetail; record?: Round }) {
  const [page, set] = useState(0);
  const n = Number(record?.players ?? c.state.playerCount);
  const q = useQuery({
    queryKey: ["odds", c.coin, record?.startTx, page, n],
    queryFn: () => readOdds(c, record, page),
    enabled: n > 0 && (!record || !!record.startTx),
    refetchInterval: record ? false : 20000,
    staleTime: record ? Infinity : 15000,
  });
  return (
    <section className="panel padded">
      <h3>Public odds</h3>
      <p>
        Each ticket earns one point per second locked. Your share of all points
        is your chance to win{record ? " at the draw" : " right now"}.
      </p>
      {!n ? (
        <Status>No tickets yet</Status>
      ) : q.error || !q.data ? (
        <Status error={q.error} retry={q.refetch} />
      ) : (
        <>
          <div className="odds line">
            <small>Player</small>
            <small>Points</small>
            <small>Chance</small>
          </div>
          {q.data.map((p) => (
            <div className="odds line" key={p.address}>
              <a
                href={addressUrl(p.address)}
                target="_blank"
                rel="noreferrer"
                className="inline"
              >
                {short(p.address)}
                <ArrowUpRight />
              </a>
              <span>{count(p.weight)}</span>
              <span className="gold">{percent(p.chance)}</span>
            </div>
          ))}
          {n > 20 && (
            <div className="split">
              <button disabled={!page} onClick={() => set(page - 1)}>
                Previous
              </button>
              <button
                disabled={(page + 1) * 20 >= n}
                onClick={() => set(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function Proof({ c, selector }: { c: CoinDetail; selector: ReactNode }) {
  const { round } = useParams();
  const r = Number(round ?? c.rounds[0]?.round ?? c.state.round);
  const record = c.rounds.find((t) => t.round === r);
  if (!record && Number(c.state.round) !== r)
    return <Status>Round not found</Status>;
  return (
    <>
      <div className="pageTitle">
        <div>
          <div className="eyebrow">
            <ShieldCheck />
            Round #{r}
          </div>
          <h1>Draw proof</h1>
        </div>
        {selector}
      </div>
      <div className="twins">
        <div className="stack">
          <section className="panel padded">
            <div className="split">
              <Stat label={c.symbol + " jackpot"}>
                <span className="gold">
                  {record ? units(record.prizeUnits) : jackpot(c)} BNB
                </span>
              </Stat>
              <Stat label="Players">
                {count(record?.players ?? c.state.playerCount)}
              </Stat>
              <span className="tag">
                {record
                  ? record.finished
                    ? "Complete"
                    : record.closed
                      ? "Cancelled"
                      : "Drawing"
                  : "Open"}
              </span>
            </div>
            <div className="line">
              Jackpot contract
              <a
                className="inline gold"
                target="_blank"
                rel="noreferrer"
                href={addressUrl(c.pot)}
              >
                {short(c.pot)}
                <ArrowUpRight />
              </a>
            </div>
            {record ? (
              <>
                <div className="line">
                  Draw started
                  <Tx hash={record.startTx} />
                </div>
                {record.payTxs?.map((tx, i) => (
                  <div className="line" key={tx}>
                    Payout batch {i + 1}
                    <Tx hash={tx} />
                  </div>
                ))}
                {record.finished && (
                  <div className="line">
                    Draw finished
                    <Tx hash={record.finishTx} />
                  </div>
                )}
              </>
            ) : (
              <p>Transactions appear here when the draw starts.</p>
            )}
            <Link className="secondary wide" to={roundPath(c, r)}>
              View draw
            </Link>
          </section>
          <section className="panel padded privacy">
            <h3>
              <Eye />
              Public
            </h3>
            <p>Trades, the prize, locks, odds and who gets a sealed payout.</p>
            <h3>
              <LockKeyhole />
              Private
            </h3>
            <p>
              Zama lets the contract draw and compare numbers while they stay
              encrypted. The random number, the winner and each amount stay
              hidden.
            </p>
            <small>
              Cashing out reveals the amount and may identify the winner.
              Privacy depends on Zama’s key holders not working together.
            </small>
          </section>
        </div>
        <Odds key={c.coin + r} c={c} record={record} />
      </div>
    </>
  );
}
