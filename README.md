# Omikuji

**A secret jackpot for meme coins on BNB Chain. Every trade fills it, one holder wins, and only they know.**

At a Japanese shrine you draw an *omikuji*, a folded paper fortune, and open it yourself. Omikuji does the same for a meme coin. A share of every trade goes into a jackpot. Each round, every player gets a folded fortune. One holds the whole jackpot, the rest hold zero, and from the outside they all look the same.

Runs on BSC testnet only.

## How a round works

1. **Launch.** A coin starts on Four.meme's OpenFour or Flap Pool Launch with an Omikuji jackpot as its tax vault.
2. **Trade.** The trading tax arrives in the jackpot as BNB.
3. **Lock.** Holders lock coins for tickets. A ticket's weight grows with every second it stays locked in the round, so locking at the last moment gives almost no chance.
4. **Draw.** The contract picks an encrypted random number with Zama FHE and compares it with each player's share while everything stays encrypted.
5. **Open.** Every player is sent an encrypted payout in the same kind of transfer. Only the player it was sent to can decrypt it.

```
 OpenFour coin ─ ForwardVault ─┐
                               ├─▶ jackpot (BNB) ─▶ encrypted draw ─▶ one sealed payout per player
 Flap coin ─── tax processor ──┘                      Zama FHE          winner: jackpot, others: 0
```

## What is public and what is private

| Public | Private |
|---|---|
| Jackpot size, tax and trades | The random number |
| Who locked, how much and for how long | Who won |
| Every player's odds | How much each payout holds |
| Number of players and all draw transactions | What a player saw when they opened it |

[docs/privacy.md](docs/privacy.md) has the threat model and the ways a winner can still give themselves away.

## Run it

Needs Node 22 and [Foundry](https://getfoundry.sh).

```bash
cd contracts && npm ci && npm test        # jackpot tests on a local FHE mock
npm run test:fork                         # a real Flap launch on a BSC testnet fork

cd ../server && npm ci
KEEPER_KEY=0x... CREATE_SIGNER_KEY=0x... npm start   # index and draw keeper on :8788

cd ../web && npm ci && npm run dev        # the app
PRIVATE_KEY=0x... npx tsx scripts/e2e.ts  # launch, trade, lock, draw, open and cash out on BSC testnet
```

`CREATE_SIGNER_KEY` must belong to the operator of the OpenFour testnet core in `contracts/deployments/bsc-testnet.json`. Set `TRUST_PROXY=1` only behind a proxy that sets `x-real-ip` itself.

## Repository

- `contracts/src/pot/PotCore.sol` tickets, encrypted draw and payouts
- `contracts/src/pot/OpenFourPotVault.sol` the jackpot as an OpenFour tax vault template
- `contracts/src/pot/FlapPotVault.sol`, `FlapPotVaultFactory.sol` the jackpot as a Flap Pool Launch vault
- `contracts/src/pot/ConfidentialBNB.sol` WBNB with encrypted balances (ERC-7984), used for payouts
- `contracts/src/flap/` Flap's published vault interfaces and base contracts (MIT)
- `server/` event index and a keeper that starts draws and sends payouts. Anyone can do the same from their own wallet.
- `web/` the app. `web/src/chain/` holds all contract calls.

## Limits

- Not audited. Testnet only. Prize draws are regulated in many countries, so a mainnet version needs legal advice first.
- The ticket cap is per wallet. Someone can split coins over several wallets to pass it.
- OpenFour's bonding curve runs on our own deployment of its published testnet contracts.
- The Flap vault can be upgraded by Flap's guardian, as Flap requires. OpenFour jackpots cannot be changed.
