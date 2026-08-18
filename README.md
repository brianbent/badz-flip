# BadDadz Flip

Coin-flip golf betting & scorekeeping for the group. Weekends are for Flip.

**Live app:** https://badz-flip-dev.netlify.app/

A single-page app (`index.html`) with a small Netlify Functions backend for saving
completed rounds so they can be reviewed later.

## Using the app

Log in at the URL above:

| Role | User ID | Password | Can do |
|---|---|---|---|
| Scorekeeper | `BADZ` | `FLIP` | Run a round, enter scores, edit holes |
| Admin | `BADZADMIN` | `FLIPADMIN` | Everything a scorekeeper can, plus delete saved rounds |
| Viewer | — | — | "Just watching? View only" link on the login screen — read-only |

Saved rounds live under **Past rounds** (button on the setup screen).

## Running locally

```
npm install
npx netlify dev
```

Opens at `http://localhost:8888/`. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the
full local-setup and deploy reference, and [`docs/MILESTONES.md`](docs/MILESTONES.md) for
the build history of how this app got its saved-games/login features.

## Rules of the game

*(Also available in-app: Setup screen → "View Full Rules")*

### 1. The Flip (Holes 1–15)

- Each player flips a two-sided coin (Red or Blue).
- Players landing on **Red** form one team; **Blue** form the other.
- **All same color:** the bet doubles and players must reflip. If all same again, double
  again and reflip — continue until at least one player has a different color. No individual
  best-ball option.
- **One player alone on a color:** the bet doubles. That player chooses either to play solo
  against the field, or to double the bet again and pick any partner (making it 2 vs. the rest).

### 2. Scoring & payouts

- Teams compete using **best ball** (the lowest score on each side wins the hole for that team).
- Each loser pays the unit bet. The total pot is split equally among winners, so both sides
  risk the same total money.
  - Example (1 vs. 3 at $5): the losing side pays $15 total; the winner receives $15.
  - Example (2 vs. 3 at $2): three losers pay $2 each = $6 pot; two winners each get $3.
- **Each birdie** on the winning team (if the other team has no birdie or better): ×2 —
  multiple birdies stack (2 birdies = ×4).
- **Each eagle** on the winning team (if the other team has no eagle or better): ×3 — stacks.
- **Each albatross** on the winning team (if the other team has none): ×4 — stacks.
- **4 players:** base bet $2–$20 (same unit both sides).
- **5 players:** choose $2/$3, $4/$6, $6/$9, $8/$12, or $10/$15 — the 2-person side pays the
  higher amount, the 3-person side the lower, so team totals match. A solo player pays 4×
  the lower amount.

### 3. Wolf holes (16–18)

- Before each of holes 16, 17, and 18, the player **down the most money** becomes the **Wolf**.
- The Wolf sets the wager per player for that hole.
- **Max wager** = half of the Wolf's current deficit.
  - **4-player:** the Wolf sets the bet per player, in whole dollars.
  - **5-player:** the wager (on Wolf + partner) is in multiples of $3, so both sides' totals
    match in whole dollars. In a 5-player game, the Wolf and partner each risk the wager; the
    three opponents together risk the same total (each paying two-thirds of the wager).
- The Wolf picks one partner, forming a 2-player team vs. the field (best ball).
- The same scoring, birdie/eagle multipliers, and equal-side payout rules apply.

### 4. End of round

After hole 18, players settle their final net winnings/losses via Venmo, using the suggested
minimal-payment settlement the app computes automatically.
