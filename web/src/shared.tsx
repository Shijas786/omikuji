import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useNavigate } from "react-router-dom";
import { type Address, type Hex, formatEther, formatUnits } from "viem";
import { ArrowUpRight, Clock3, RefreshCcw, LoaderCircle } from "lucide-react";
import { type Coin, type CoinDetail, getCoin, getCoins } from "./chain/api";
import { CBNB_UNIT, txUrl } from "./chain/config";
import { readPosition } from "./chain/actions";

const PaperScene = lazy(() => import("./Scene"));
export function Scene() {
  return (
    <Suspense fallback={<div className="scene" />}>
      <PaperScene />
    </Suspense>
  );
}

export const short = (value: string) =>
  value.slice(0, 6) + "…" + value.slice(-4);
export const eq = (a?: string, b?: string) =>
  !!a && a.toLowerCase() === b?.toLowerCase();
export const count = (x: bigint | number) => x.toLocaleString("en-US");
export const percent = (x: number) =>
  x > 0 && x < 0.0001 ? "<0.01%" : (x * 100).toFixed(2) + "%";
export const coins = (x: bigint) =>
  Number(formatEther(x)).toLocaleString("en-US", { maximumFractionDigits: 4 });
export const units = (x: bigint) => formatUnits(x, 6);
export const pot = (c: Coin) => c.state.pot / CBNB_UNIT + c.state.carriedUnits;
// A fraction of a payout unit stays in the pot until more trades arrive.
export const jackpot = (c: Coin) =>
  pot(c) || !c.state.pot
    ? units(pot(c))
    : c.state.pot < 1000000000n
      ? "<0.000000001"
      : formatUnits(c.state.pot / 1000000000n, 9);
export const bnb = (wei: bigint) =>
  Number(formatEther(wei)).toLocaleString("en-US", {
    maximumSignificantDigits: 5,
  });
export const venue = (c: Coin) =>
  c.platform === "openfour" ? "OpenFour" : "Flap";
export const roundPath = (c: Coin, r: bigint | number = c.state.round) =>
  "/draw/" + c.coin + "/" + r;
export const coinPath = (c: Coin) => "/coins/" + c.coin;
export const proofPath = (c: Coin, r: number) => "/proof/" + c.coin + "/" + r;
export const jackpotWei = (c: Coin) =>
  c.state.pot + c.state.carriedUnits * CBNB_UNIT;
const byJackpot = (list: Coin[]) =>
  [...list].sort((a, b) => Number(jackpotWei(b) - jackpotWei(a)));
export const useCoins = () =>
  useQuery({
    queryKey: ["coins"],
    queryFn: getCoins,
    select: byJackpot,
    refetchInterval: 8000,
  });
export const useCoin = (coin?: Address, interval: number | false = 5000) =>
  useQuery({
    queryKey: ["coin", coin],
    queryFn: () => getCoin(coin!),
    enabled: !!coin,
    refetchInterval: interval,
  });
export const usePosition = (c: Coin, address?: Address) =>
  useQuery({
    queryKey: ["position", c.coin, address],
    queryFn: () => readPosition(c.coin, c.pot, address!),
    enabled: !!address,
    refetchInterval: 15000,
  });
export function useNow() {
  const [t, set] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(() => set(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return t;
}
export function Time({ c }: { c: Coin }) {
  const t = useNow();
  const n = Math.max(0, Number(c.state.roundEndsAt) - t);
  const label = c.state.drawing
    ? "Drawing now"
    : n
      ? ""
      : c.state.playerCount < 3
        ? "Needs 3 players"
        : !pot(c)
          ? "Waiting for trades"
          : "Ready to draw";
  return (
    <span className="time">
      <Clock3 size={17} />
      {label ||
        [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
          .map((v) => String(v).padStart(2, "0"))
          .join(":")}
    </span>
  );
}
const portraits: Record<string, string> = {
  "0xab73504b79c18624d0f31ef90808b03921fc29f8": "daruma",
  "0x1c57350e75ec85512ac3637d6057ba601885044a": "maneki",
  "0xfdd1a37c1c34e72533fa86ff6d6607b19b1b8c11": "koi",
};

export function Avatar({ c }: { c: Coin }) {
  const portrait = portraits[c.coin.toLowerCase()];
  if (portrait)
    return <img className="avatar" src={`/${portrait}.svg`} alt="" />;

  // Fold a different floral crest from each coin address.
  const seed = Number.parseInt(c.coin.slice(2, 10), 16);
  const hue = seed % 360;
  const petals = 5 + ((seed >> 9) & 3);
  const width = 9 + ((seed >> 12) & 7);
  return (
    <svg className="avatar" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill={`hsl(${hue} 49% 24%)`} />
      {Array.from({ length: petals }, (_, i) => (
        <g key={i} transform={`rotate(${(i * 360) / petals} 50 50)`}>
          <path d={`M50 50l-${width} -25L50 7Z`} fill="#ffedc4" />
          <path
            d={`M50 50l${width} -25L50 7Z`}
            fill={`hsl(${hue + 35} 78% 67%)`}
          />
        </g>
      ))}
      <circle
        cx="50"
        cy="50"
        r="10"
        fill="#ffba40"
        stroke="#fff0ca"
        strokeWidth="3"
      />
    </svg>
  );
}
export function Identity({ c }: { c: Coin }) {
  return (
    <span className="identity">
      <Avatar c={c} />
      <span>
        <strong>{c.name}</strong>
        <small>
          {c.symbol} · {venue(c)}
        </small>
      </span>
    </span>
  );
}
export function Tx({ hash, children }: { hash?: Hex; children?: ReactNode }) {
  return hash ? (
    <a
      className="inline gold"
      target="_blank"
      rel="noreferrer"
      href={txUrl(hash)}
    >
      {children || short(hash)} <ArrowUpRight size={15} />
    </a>
  ) : (
    <span>Indexing…</span>
  );
}
export function Status({
  error,
  retry,
  children,
}: {
  error?: unknown;
  retry?: () => unknown;
  children?: ReactNode;
}) {
  return (
    <div className="status" role="status">
      {error ? (
        <>
          <span>Couldn’t load this data.</span>
          {retry && (
            <button onClick={retry}>
              <RefreshCcw />
              Retry
            </button>
          )}
        </>
      ) : (
        children || (
          <>
            <LoaderCircle className="spin" />
            Loading…
          </>
        )
      )}
    </div>
  );
}
export function Stat({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="stat">
      <small>{label}</small>
      <strong>{children}</strong>
    </div>
  );
}
export function Selected({
  children,
}: {
  children: (c: CoinDetail, selector: ReactNode) => ReactNode;
}) {
  const { coin, round } = useParams();
  const all = useCoins();
  const address = (coin || all.data?.[0]?.coin) as Address | undefined;
  const detail = useCoin(address);
  const navigate = useNavigate();
  const kind = location.pathname.split("/")[1];
  if (!coin && !all.data?.length)
    return all.data ? (
      <Empty />
    ) : (
      <Status error={all.error} retry={all.refetch} />
    );
  if (!detail.data)
    return <Status error={detail.error} retry={detail.refetch} />;
  const c = detail.data;
  const past = c.rounds.filter((r) => r.round !== Number(c.state.round));
  const current = kind !== "proof" || !past.length || c.state.drawing;
  const chosen = round ?? (current ? String(c.state.round) : past[0].round);
  return (
    <>
      {detail.error && (
        <p role="alert">Updates paused. Showing the last data received.</p>
      )}
      {children(
        c,
        <div className="filters">
          <Avatar c={c} />
          <select
            aria-label="Choose coin"
            value={c.coin}
            onChange={(e) => navigate("/" + kind + "/" + e.target.value)}
          >
            {all.data?.map((i) => (
              <option key={i.coin} value={i.coin}>
                {i.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Choose round"
            value={chosen}
            onChange={(e) =>
              navigate("/" + kind + "/" + c.coin + "/" + e.target.value)
            }
          >
            <option value={String(c.state.round)}>
              Round #{String(c.state.round)} · Live
            </option>
            {past.map((i) => (
              <option key={i.round} value={i.round}>
                Round #{i.round}
              </option>
            ))}
          </select>
        </div>,
      )}
    </>
  );
}
export function Empty() {
  return (
    <Status>
      No coins yet.{" "}
      <Link className="gold" to="/launch">
        Launch the first one
      </Link>
    </Status>
  );
}
