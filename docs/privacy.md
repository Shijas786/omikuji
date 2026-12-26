# Privacy and threat model

## Who can see what

- **Anyone** sees locks, odds, the jackpot size and that each player got a payout. They see an encrypted handle where the amount would be.
- **A player** can decrypt their own payouts and sealed balance with one signature.
- **Zama's key holders** could decrypt values if enough of them worked together. Omikuji relies on Zama's threshold network not doing that.
- **The Omikuji server** sees only public chain data and never receives a decrypted result. It does see the network address of its visitors.

## How the winner is chosen

Each player owns a slice of the range from 0 to the total weight, where weight is tickets multiplied by seconds locked this round. The contract computes `target = random * totalWeight / 2^64` while encrypted. For each player it checks whether the target falls below the end of their slice. The first player for whom that becomes true gets the jackpot, everyone else gets zero, and no result is ever decrypted by the contract. The slices are public, so anyone can check that the odds were applied as stated.

## Attacks and answers

| Attack | Answer |
|---|---|
| Lock just before the draw | Weight counts seconds locked, so a late lock has almost none |
| Unlock or lock after the draw starts | Both are blocked until every player is paid |
| Fill the round with dust wallets to make the draw expensive | Each seat needs at least 1/10,000 of the coin's supply |
| Leave a draw half finished | Anyone can continue it. After one day anyone can cancel it, which frees all coins and moves an unpaid jackpot to the next round. If some players were already paid, nobody can tell whether the jackpot is still there, so any leftover joins the next prize without being announced |
| Guess the winner in a tiny round | A draw needs three players. More players hide the winner better |
| List a fake coin | The server checks that the coin's tax really goes to that jackpot and that the jackpot runs our code |
| Read another player's fortune | Zama's network refuses: only the recipient has permission |

## How a winner can reveal themselves

- **Cashing out.** Turning sealed BNB into normal BNB publishes the amount. Cashing out the whole prize right after a draw points to the winner. Waiting, or taking smaller amounts, makes the link weaker but does not remove it.
- **Playing with several wallets you control.** If one person controls all but one of the wallets in a round, they learn the last player's result.
- **Spending or saying so.** Nothing on chain can hide what a winner does elsewhere.

Every wallet, lock and trade is public. Omikuji hides the result of the draw, not who took part.
