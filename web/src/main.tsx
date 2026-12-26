import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Home as House,
  Coins as Tokens,
  Mail,
  ShieldCheck,
  Rocket,
  WalletMinimal,
  Hexagon,
} from "lucide-react";
import { Home, Coins } from "./Home";
import { Market } from "./Market";
import { WalletProvider, useWallet } from "./Wallet";
import { MyWallet } from "./MyWallet";
import { Draw } from "./Draw";
import { Proof } from "./Proof";
import { Launch } from "./Launch";
import { short, Selected } from "./shared";
import "./style.css";
import "./pages.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 3500, structuralSharing: false },
  },
});
const links = [
  ["/", "Home", House],
  ["/coins", "Coins", Tokens],
  ["/draw", "Draw", Mail],
  ["/launch", "Launch", Rocket],
  ["/proof", "Proof", ShieldCheck],
] as const;
function App() {
  const { wallet, busy, connect } = useWallet();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      <header>
        <div className="wrap">
          <Link className="brand" to="/">
            <img src="/crane.svg" alt="" />
            Omikuji
          </Link>
          <nav>
            {links.map(([to, title, Icon]) => (
              <NavLink key={to} to={to}>
                <Icon />
                {title}
              </NavLink>
            ))}
          </nav>
          {wallet ? (
            <Link
              className="secondary connect"
              to="/wallet"
              aria-label="My wallet"
            >
              <WalletMinimal />
              {short(wallet.account.address)}
            </Link>
          ) : (
            <button
              className="secondary connect"
              onClick={connect}
              disabled={busy}
            >
              <WalletMinimal />
              Connect wallet
            </button>
          )}
        </div>
      </header>
      <div className="wrap">
        <main>
          <div key={pathname} className="route">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/coins" element={<Coins />} />
              <Route
                path="/coins/:coin"
                element={<Selected>{(c) => <Market c={c} />}</Selected>}
              />
              <Route
                path="/draw/:coin?/:round?"
                element={
                  <Selected>
                    {(c, selector) => <Draw c={c} selector={selector} />}
                  </Selected>
                }
              />
              <Route
                path="/proof/:coin?/:round?"
                element={
                  <Selected>
                    {(c, selector) => <Proof c={c} selector={selector} />}
                  </Selected>
                }
              />
              <Route path="/launch" element={<Launch />} />
              <Route path="/wallet" element={<MyWallet />} />
              <Route
                path="*"
                element={<Link to="/">Page not found · Back home</Link>}
              />
            </Routes>
          </div>
        </main>
        <footer>
          <span className="inline">
            <Hexagon />
            BSC testnet
          </span>
          <Link to="/wallet" className="inline">
            <WalletMinimal />
            My wallet
          </Link>
          <Link to="/proof" className="inline">
            <ShieldCheck />
            Encrypted with Zama
          </Link>
        </footer>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <QueryClientProvider client={queryClient}>
      <WalletProvider>
        <App />
      </WalletProvider>
    </QueryClientProvider>
  </BrowserRouter>,
);
