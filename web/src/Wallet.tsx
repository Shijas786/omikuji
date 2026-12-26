import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { type Hex } from "viem";
import { useQueryClient } from "@tanstack/react-query";
import {
  WalletMinimal,
  ArrowRight,
  UserRound,
  LoaderCircle,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type { Wallet } from "./chain/actions";
import { publicClient } from "./chain/config";
import { fundGuest } from "./chain/api";
import { Tx } from "./shared";

type Result = { hash?: Hex };
type Work<T> = (wallet: Wallet, step: (message: string) => void) => Promise<T>;
type Access = {
  wallet?: Wallet;
  guest: boolean;
  busy: boolean;
  connect: () => void;
  disconnect: () => void;
  run: <T extends Result>(
    label: string,
    job: Work<T>,
  ) => Promise<T | undefined>;
};
const Context = createContext<Access>(null!);
export const useWallet = () => useContext(Context);
const mode = "omikuji-session";
export function reason(e: unknown) {
  const raw =
    e instanceof Error
      ? "shortMessage" in e
        ? String(e.shortMessage)
        : e.message
      : "";
  if (/rejected|denied/i.test(raw)) return "Request declined in your wallet.";
  if (/insufficient funds/i.test(raw))
    return "Not enough BNB for this transaction and its network fee.";
  if (/reverted/i.test(raw))
    return "The contract declined this action. Refresh the balance and check the amount.";
  if (/fetch|network|HTTP|request failed/i.test(raw))
    return "Could not reach the network. Check your connection and try again.";
  return raw.split("\n")[0].slice(0, 170) || "Could not complete this action.";
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [wallet, setWallet] = useState<Wallet>();
  const [modal, show] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, set] = useState<{
    message: string;
    error?: boolean;
    hash?: Hex;
  }>();
  const observed = useRef(false);
  const guest = wallet?.account.type === "local";
  const hide = () => show(false);
  function fail(e: unknown) {
    set({ message: reason(e), error: true });
  }
  async function run<T extends Result>(
    label: string,
    job: Work<T>,
  ): Promise<T | undefined> {
    if (!wallet) {
      show(true);
      return;
    }
    if (busy) return;
    setBusy(true);
    const step = (message: string) => set({ message });
    try {
      step(label + "…");
      if (!guest) await (await import("./connect")).ensureNetwork();
      const result = await job(wallet, step);
      set(
        result.hash
          ? { message: label + " confirmed", hash: result.hash }
          : undefined,
      );
      void client.invalidateQueries();
      return result;
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function login(type: string, restore = false) {
    hide();
    setBusy(true);
    set({
      message: type === "guest" ? "Opening guest wallet…" : "Loading wallets…",
    });
    try {
      localStorage.setItem(mode, type);
      if (type === "guest") {
        const w = await (await import("./guest")).guestWallet();
        setWallet(w);
        const address = w.account.address;
        const funded = "funded:" + address;
        if (
          !restore &&
          !localStorage.getItem(funded) &&
          !(await publicClient.getBalance({ address }))
        ) {
          set({ message: "Getting test BNB…" });
          const { hash } = await fundGuest(address);
          localStorage.setItem(funded, hash);
          set({ message: "Test BNB received", hash });
          void client.invalidateQueries();
          return;
        }
      } else {
        const mod = await import("./connect");
        if (!observed.current) {
          observed.current = true;
          mod.observe((w) => {
            if (localStorage.getItem(mode) === "external") setWallet(w);
          });
        }
        if (!restore) await mod.connect();
      }
      set(undefined);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const type = localStorage.getItem(mode);
    if (type) void login(type, true);
  }, []);
  useEffect(() => {
    if (!notice || busy || notice.error) return;
    const timer = setTimeout(() => set(undefined), 11000);
    return () => clearTimeout(timer);
  }, [notice, busy]);
  function disconnect() {
    localStorage.removeItem(mode);
    if (!guest)
      void import("./connect").then((m) => m.disconnect()).catch(fail);
    setWallet(undefined);
    set(undefined);
    client.clear();
  }
  return (
    <Context.Provider
      value={{
        wallet,
        guest,
        busy,
        connect: () => show(true),
        disconnect,
        run,
      }}
    >
      {children}
      {modal && (
        <Dialog close={hide}>
          <h2>Connect wallet</h2>
          <p>Choose how you’d like to play.</p>
          <button className="primary wide" onClick={() => login("guest")}>
            <UserRound />
            Use guest wallet
            <ArrowRight />
          </button>
          <small>
            A test wallet stored only in this browser. New guests can get 0.003
            test BNB while supplies last. Clearing site data removes access.
          </small>
          <div className="rule" />
          <button className="secondary wide" onClick={() => login("external")}>
            <WalletMinimal />
            Connect your wallet
          </button>
          <small>
            Use a browser wallet or WalletConnect. Switch to BSC testnet (97)
            when prompted.
          </small>
        </Dialog>
      )}
      {notice && (
        <div className="toast panel" role={notice.error ? "alert" : "status"}>
          {busy ? (
            <LoaderCircle className="spin" />
          ) : notice.error ? (
            <AlertCircle />
          ) : (
            <CheckCircle2 className="mint" />
          )}
          <div>
            {notice.message}
            {notice.hash && (
              <div>
                <Tx hash={notice.hash}>View transaction</Tx>
              </div>
            )}
          </div>
          {!busy && (
            <button aria-label="Dismiss" onClick={() => set(undefined)}>
              <X />
            </button>
          )}
        </div>
      )}
    </Context.Provider>
  );
}
export function Dialog({
  close,
  children,
}: {
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="panel padded"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="stack">
        <button className="close" onClick={close} aria-label="Close">
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
