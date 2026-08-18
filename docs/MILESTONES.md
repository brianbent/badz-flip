# Build log — saved games + admin/user roles

Plan: see the approved plan for the full milestone list and rationale. This file
is the running record of what actually happened at each step: what changed,
how it was tested, and what's next. A visual version of this same log is kept
in sync as a published Artifact (link posted in chat after each update).

For the step-by-step commands to actually ship a change (which Netlify account/site,
env vars, the visitor-access gotcha, rollback), see [`DEPLOYMENT.md`](./DEPLOYMENT.md).

---

## Milestone 0 — Git + local tooling bootstrap
**Status:** ✅ Done — 2026-08-18

**What changed**
- `git init`, default branch renamed to `main`
- `.gitignore` — `node_modules/`, `.env`, `.netlify/`, `deno.lock`, `.claude/`
- `package.json` / `package-lock.json` — added `netlify-cli` as a pinned dev dependency
- `netlify.toml` — `publish = "."`, `functions = "netlify/functions"`
- `netlify/functions/` — created, empty (first function lands in Milestone 1)

**Tested**
- `npx netlify dev` → served `flip_baddadz_simple.html` unchanged at `localhost:8888`
  (`curl -o /dev/null -w "%{http_code}" http://localhost:8888/flip_baddadz_simple.html` → `200`)
- Root `/` returns 404 — expected, no `index.html` exists; not part of this plan

**Shipped**
- Committed as `feat: initialize git repo and Netlify CLI tooling`
- Remote added: `git@github.com:brianbent/badz-flip.git`
- Pushed, `main` tracking `origin/main`

---

## Milestone 1 — Hello-world Function + Blobs check
**Status:** ✅ Done — 2026-08-18

**What changed**
- `npm install @netlify/blobs`
- `netlify/functions/ping.js` — writes `{hello, ts}` to a `debug` Blobs store, reads it back

**Blocker hit + resolved:** local Blobs emulation needs this folder linked to a real Netlify
account/site (it's not fully offline) — the CLI wasn't logged in yet. Brian ran
`netlify login` and I created a new site, `badz-flip-dev` (https://badz-flip-dev.netlify.app),
separate from whatever's currently live, and linked this folder to it.

**Important finding:** Netlify Functions has two formats — the old `exports.handler = async () => {}`
style ("Lambda compatibility mode") and the modern "V2" style
(`export default async (req) => new Response(...)`). Netlify Blobs' site/token context is
**only auto-injected into V2 functions**, both locally and in production — V1 functions throw
`MissingBlobsEnvironmentError`. This is intentional (confirmed in netlify-cli's own source
comments), not a bug. **All functions going forward use the V2 format.**

**Tested**
- `curl localhost:8888/.netlify/functions/ping` twice → `200` both times, `ts` differs,
  `readBack` matches `wrote` — confirms write-then-read against Blobs works locally

**Follow-up fix:** `netlify dev` warned `ping.js is using the legacy CommonJS format` even
though the file's content was already V2/ESM syntax — the `.js` extension (with no
`"type": "module"` in `package.json`) made the module format ambiguous to Netlify's bundler.
Renamed to `ping.mjs`; warning gone, behavior unchanged. **All functions from here on use
the `.mjs` extension.**

---

## Milestone 2 — Data model + `save-game`
**Status:** ✅ Done — 2026-08-18

**What changed**
- `netlify/functions/save-game.mjs` — `POST`, validates `players` is a non-empty array,
  generates `id` (date + random suffix, e.g. `20260818-2edf305c`) and `savedAt` server-side
  (never trusts the client for those), writes the record as JSON to the `games` Blobs store

**Data model** (one blob per game, keyed by `id`):
```
{ id, savedAt, displayName, course, totalHoles, baseBet, players, holeHistory, settlements }
```
Deliberately just today's end-of-round `state`, trimmed to what `renderEndScreen()` already
shows — no new concepts. `settlements` will be precomputed client-side via the existing
`computeSettlements()` before saving (wired up in Milestone 6).

**Tested**
- POST a realistic 4-player round → `200 {"id": "20260818-2edf305c"}`
- Inspected the local Blobs sandbox file directly (`.netlify/blobs-serve/entries/.../site:games/<id>`)
  → stored JSON matches exactly what was sent, plus the generated `id`/`savedAt`/`displayName`
- Empty `players: []` → `400`, missing `players` key → `400`, `GET` instead of `POST` → `405`,
  malformed JSON body → `400` — all four validation guards confirmed working

---

## Milestone 3 — `list-games` / `get-game`
**Status:** ✅ Done — 2026-08-18

**What changed**
- `netlify/functions/list-games.mjs` — `GET`, uses Blobs `store.list()` to get all keys in the
  `games` store, fetches each record and returns lightweight summaries (id, savedAt,
  displayName, course, totalHoles, player totals — no `holeHistory`), sorted newest-first
- `netlify/functions/get-game.mjs` — `GET ?id=...`, returns the full record for one game
  (including `holeHistory` and `settlements`) for a detail view; `400` if `id` is missing,
  `404` if it doesn't exist

**Tested**
- Saved 3 games total (varying courses/hole counts/player counts) → `list-games` returned all
  3, newest first, summaries only (no `holeHistory` in the payload)
- `get-game?id=<valid>` → full record including `holeHistory`/`settlements`, matches what
  was saved
- `get-game` with no `id` → `400`; `get-game?id=does-not-exist` → `404`

---

## Milestone 4 — `delete-game` with server-side admin check
**Status:** ✅ Done — 2026-08-18

**What changed**
- `.env` (local, gitignored) — generated a random `ADMIN_TOKEN` value with
  `node -e "crypto.randomBytes(24).toString('hex')"`
- `netlify/functions/delete-game.mjs` — `DELETE` with `{ id }` in the body and an
  `x-admin-token` header; compares the header against `process.env.ADMIN_TOKEN`. Missing/wrong
  token → `401`, blob untouched. Missing `ADMIN_TOKEN` env var entirely → `500` (fails closed,
  never fails open to "anyone can delete"). Correct token → `store.delete(id)`, `200`.

This is the one function where the server (not just the UI) enforces permission — a non-admin
calling this endpoint directly can't delete a game just because the delete button is hidden
from them client-side. It's not full per-user auth (no way to know *which* human it is), just
proof the request came through the admin login flow (Milestone 5 wires that up client-side).

**Tested**
- No `x-admin-token` header → `401`, game still in `list-games`/`get-game`
- Wrong token value → `401`, game still there
- Missing `id` in body (with correct token) → `400`
- Correct token → `200 {"success":true}`, then confirmed `404` from `get-game` and gone from
  `list-games`

---

## Milestone 5 — Reconnect real login, add admin role
**Status:** ✅ Done — 2026-08-18

**What changed** (`flip_baddadz_simple.html` only — first change to the main app file)
- Added `ADMIN_USER`/`ADMIN_PASS` constants and a client-side `ADMIN_TOKEN` constant that
  matches the server's `.env` value (needed later for delete-game calls in Milestone 6)
- `isEditor()` now returns true for both `'editor'` and `'admin'` — every existing
  editor-gated UI element automatically also works for admins, no other changes needed
- Added `isAdmin()`; `tryLogin()` now checks admin credentials first, then editor,
  storing the admin token in `localStorage['flip_admin_token']` on admin login
- Added `signOut()` — clears auth and returns to login, without ending an in-progress round
  (kept `logoutAuth()`'s existing "end round" meaning untouched)
- **Removed both hard-forced `authMode = 'editor'` lines** (`renderApp()`, `initApp()`) —
  login had been 100% dead code since before this project started; it's now live
- Added a role badge + "Sign out" link to the setup screen header
- **Found while testing:** `renderLogin()` never actually had a way to enter viewer mode —
  `enterViewer()` was defined but not called from anywhere, even before today. Added a
  "Just watching? View only (read-only)" link to the login screen so the viewer role is
  actually reachable.

**Tested in a real browser** (not just curl) via `netlify dev` + Claude in Chrome, fresh
`localStorage` each time:
- Login screen now genuinely appears (previously impossible)
- Admin login (`BADZADMIN`/`FLIPADMIN`) → "ADMIN" badge; confirmed via devtools that
  `localStorage['flip_admin_token']` exactly matches the server's `.env` `ADMIN_TOKEN`
- Sign out → back to login screen
- Editor login (`BADZ`/`FLIP`) → "SCOREKEEPER" badge (not admin)
- Viewer link → "VIEWER" badge
- Full regression check: editor login → filled 4 players → started a round → hole 1/18
  game screen (flip toggles, bet preview, etc.) rendered exactly as before — no changes to
  any game logic

---

## Milestone 6 — Wire `save-game` in + saved-games list screen
**Status:** ✅ Done — 2026-08-18

**What changed** (`flip_baddadz_simple.html` only)
- `buildGameRecordFromState()` / `saveGameToServer()` — builds the save-game payload from
  the live `state` (reusing the existing `computeSettlements()`) and POSTs it; fire-and-forget,
  never blocks gameplay if the network call fails
- Auto-save hook in `acceptHoleResult()`: fires `saveGameToServer()` right after
  `state.roundComplete` becomes `true`. Known, accepted limitation: editing and re-locking a
  completed round's last hole fires this again, creating a second saved record rather than
  overwriting — not worth the extra bookkeeping at this app's scale
- Manual "Save this round" button on `renderEndScreen()` (same helper) as a fallback if the
  automatic save fails
- New `state.showSavedGames` (+ `savedGamesList`/`savedGamesError`/`savedGameDetail`) and a
  matching `renderApp()` branch, alongside the existing `showEditPicker`/`showScorecard` pattern
- `renderSavedGames()` (list, fetches `list-games`) and `renderSavedGameDetail()` (fetches
  `get-game`, reuses the same standings/settlement layout as the live end screen) —
  admin-only delete buttons in both, calling `deleteSavedGame()`
- "Past rounds" entry point button added to `renderSetup()`

**Found while testing:** `renderLogin()`'s viewer path was already covered in Milestone 5;
no new gaps found here.

**Tested in a real browser** via `netlify dev` + Claude in Chrome:
- Simulated a completed round and called `saveGameToServer()` directly (same function the
  real hole-completion hook calls) → toast "Round saved to Past Rounds.", confirmed via
  `list-games`
- Opened "Past rounds" as admin → list showed correct standings/course/date; opened detail →
  standings + settlement rendered correctly (verified against `computeSettlements()` output),
  "Delete this round" button present
- Deleted from both the detail view and the list view (via `window.confirm` stub, since real
  `confirm()` dialogs block browser automation) → both removed the record, confirmed gone via
  `list-games`
- Logged in as editor (not admin) → "Past rounds" list showed the same round with **no delete
  button**; confirmed `localStorage['flip_admin_token']` is `null` for non-admin roles, so even
  a manual call would be rejected server-side (defense in depth, not just a hidden button)
- Clicked the real "Save this round" button on the actual end screen (not a console call) →
  worked identically, no regressions to the existing standings/settlement/scorecard UI

---

## Milestone 7 — Deploy
**Status:** ✅ Done — 2026-08-18

**What happened**
- Set `ADMIN_TOKEN` on the Netlify site (`netlify env:set`, all contexts) to match the local
  `.env` value
- `npx netlify deploy --prod` — bundled and shipped all 5 functions + the static app in ~10s

**Blocker hit + resolved:** the site (`badz-flip-dev`, created in Milestone 1 for local Blobs
testing) lived on a Netlify account plan tagged `nf_team_dev` with
`account_sso_login_context: "all"` — every request, including the static HTML itself,
redirected through a Netlify login page. This wasn't a setting my code touched; it's a
built-in restriction of that account tier, not a per-site API toggle. Brian made the site
public himself from the Netlify dashboard; confirmed working immediately after (one transient
401 on the very next request was edge-cache propagation lag, resolved on retry).

**Decisions made with Brian along the way**
- Deploy target: promote `badz-flip-dev` (the throwaway site from Milestone 1) to production,
  rather than touching whatever site currently hosts the original live page
- Deploy mechanism: manual `netlify deploy --prod` per change, not continuous deploy from GitHub

**Tested against the real production URL** (not local `netlify dev`):
- Static app loads (`200`)
- `ping` → Blobs read/write works in production
- `save-game` → `200`, returns an id
- `list-games` → shows the saved record
- `get-game` → full record (after the one transient redirect resolved on retry)
- `delete-game`: no token → `401`; wrong token → `401`; correct token → `200`, confirmed
  gone via a follow-up `get-game` → `404`
- Login screen confirmed rendering correctly in a real browser at the production URL
- All test records cleaned up from the production `games` Blobs store afterward

**Live URL:** https://badz-flip-dev.netlify.app/flip_baddadz_simple.html

---

## Post-launch — serve the app at the bare root URL
**Status:** ✅ Done — 2026-08-18

Brian wanted to open the app without typing `/flip_baddadz_simple.html`. Renamed the file to
`index.html` (`git mv`) — Netlify's static server serves that at `/` automatically, no
redirect rule needed.

**Tested locally:** `/` → `200`, correct `<title>` in the response; old
`/flip_baddadz_simple.html` path → `404` (expected, file no longer exists there).

**Live URL is now:** https://badz-flip-dev.netlify.app/

---

## Post-launch — link preview image (Open Graph)
**Status:** ✅ Done — 2026-08-18

Brian asked how to get a preview image to show when sharing the app's link (iMessage,
Slack, etc). Added standard Open Graph + Twitter Card meta tags to `index.html`'s `<head>`,
plus a real 1200x630 `og-image.png` at the repo root matching the app's brand (dark
background, red/blue flip-coin motif, wordmark) for `og:image` to point at.

**How the image was made:** rendered via an HTML5 Canvas (pixel-perfect at exactly 1200x630,
avoiding the unreliable scaling of screenshotting a live page), exported with
`canvas.toDataURL()`, pulled out of the browser via a real download link (the automation
tool's direct text-return path blocks base64 payloads) rather than a screenshot crop.

**Tested locally:** `/` returns the new meta tags with `og:image` as an absolute URL
(required — relative paths don't resolve for a crawler with no browser context);
`/og-image.png` returns `200` with `content-type: image/png`, confirmed 1200x630 via `sips`.

**Note:** `og:url`/`og:image` are hardcoded to `https://badz-flip-dev.netlify.app/` — if the
site ever moves to a different domain, these need updating too, not just the DNS/redeploy.

---

## Post-launch — silence the `util._extend` deprecation warning
**Status:** ✅ Done — 2026-08-18

Brian saw `DeprecationWarning: The 'util._extend' API is deprecated` on every local startup.
Traced it with `NODE_OPTIONS=--trace-deprecation` (the warning itself suggested this) —
the stack trace pointed to `http-proxy@1.18.1`, a transitive dependency of `netlify-cli`
(used internally for its local dev proxy), not our own code. `http-proxy`'s published
version hasn't changed in years, so there's no newer version to pull in that fixes it —
this can't be "fixed" upstream from here, only silenced locally.

**What changed:** added an `npm run dev` script (`package.json`) that sets
`NODE_OPTIONS=--no-deprecation` before running `netlify dev`. Purely cosmetic — verified
the app and all 5 functions still work identically with it set. `README.md` and
`DEPLOYMENT.md` updated to use `npm run dev` as the documented local-dev command going
forward (`npx netlify dev` still works too, just noisier).

---

## Post-launch — light/dark mode toggle
**Status:** ✅ Done (partial scope, by design) — 2026-08-18

Brian asked for a light/dark toggle. The app was 100% hardcoded to one dark palette (364
`bg-zinc-*`/`text-zinc-*`/`border-zinc-*` occurrences across 13 render functions), so this
needed real scoping rather than a quick flag flip. Scoped with Brian to: CSS custom
properties (not a redesign of every screen), toggle in the setup screen header, and **only
the core screens** (login, setup, live game) themed tonight — the rest stay dark-only,
deliberately, not an oversight.

**File modularization:** extracted the inline `<style>` block (294 lines) into `styles.css`,
linked via `<link rel="stylesheet">`. `index.html`'s ~3700 lines of JS stay inline for
now — splitting that out is bigger and riskier (inline `onclick="..."` handlers throughout
the HTML reference global function names) and wasn't needed for theming to work; tracked as
a separate future improvement if it's ever worth doing.

**Token system** (`styles.css`): `--bg`, `--surface`, `--surface-2`, `--border`,
`--border-strong`, `--ink`, `--ink-dim`, `--ink-faint`, defined on `:root` (light, the
default), overridden under `@media (prefers-color-scheme: dark)` and `:root[data-theme]`
(so the in-app toggle can override system preference either direction). Dark values are
copied exactly from the original hardcoded zinc hex values — dark mode should look
pixel-identical to before, confirmed visually.

**Toggle:** `getTheme()`/`toggleTheme()` in `index.html`, persisted to
`localStorage['flip_theme']`. An inline script at the very top of `<head>` applies a saved
choice before `styles.css` loads, avoiding a flash of the wrong theme. Toggle button (sun/moon
icon) added to both `renderLogin()` and `renderSetup()` headers.

**Screens themed:** `renderLogin`, `renderSetup`, `renderGameUI`, `renderFlipSection`,
`renderWolfSection`, `renderEditBar` — structural neutrals only (backgrounds, borders,
primary/secondary/faint text). Semantic/accent colors (button reds, amber/emerald alert
washes like `bg-amber-900/40`) were deliberately left as-is — they mostly read fine on both
themes since they're saturated brand colors on their own dark card, not page-background-tied;
a few (translucent amber/sky badge text on a now-sometimes-light surface) may have slightly
weaker contrast in light mode, a known follow-up polish item, not a broken/invisible-text bug.

**Screens NOT themed (still dark-only, unaffected by the toggle):** `renderEditPicker`,
`renderLiveScorecard`, `renderHoleResultSummary`, `renderEndScreen`, `renderSavedGames`,
`renderSavedGameDetail`, `showRulesModal`. Confirmed these still render correctly and
readably in light mode too (they just don't visually change) — not broken, just not themed
yet. Follow-up work for a future session.

**Bugs found and fixed while converting** (both would have been easy to ship broken):
- Three places in `attachSetupListeners()` (course/holes-preset/bet-choice button selection)
  manipulated `className` via `.replace(/bg-zinc-950 border-zinc-700 text-zinc-300.../, ...)`
  regexes matching the *old* hardcoded classes — once the initial render switched to
  token-based classes, these would have silently stopped matching, breaking the visual
  "selected" state on click (the underlying `state` value would still update correctly,
  just not the highlight). Updated all six `.replace()` calls to match the new token classes
  and to use plain string args instead of regex literals (the `[var(--x)]` syntax contains
  regex metacharacters that would otherwise need escaping).
- Two spots had `text-white` hardcoded on what became a token-based (sometimes-light)
  background — the "Continue Saved Round" button and the "tap LOCK TEAMS" hint text — both
  would have been invisible white-on-white in light mode. Changed to `text-[var(--ink)]`.

**Tested in a real browser** via `netlify dev` + Claude in Chrome:
- Fresh load defaulted to light mode (this browser's system preference) — confirmed clean,
  readable, well-contrasted
- Toggled to dark — pixel-matches the original screenshots from earlier in this project,
  confirming zero regression
- Logged in, checked setup screen in both themes
- Clicked "12 holes" (one of the three patched toggle buttons) in light mode — verified via
  `className` inspection (not just visually, since a CSS `transition-colors` briefly showed
  an interpolated color in one screenshot) that the selected/unselected classes are exactly
  correct
- Started a round, flipped teams, entered scores, accepted a hole result — full live-game
  flow works correctly in light mode; the still-dark `renderHoleResultSummary` screen
  appears mid-flow as expected (functional, just not yet themed) then returns to the
  light-themed game screen for hole 2
- Theme choice persisted correctly across a page reload; round-in-progress state also
  survived (unrelated to this change, confirms no interference)
- Checked browser console after a full reload — no errors or warnings

---

## Post-launch — fix light-mode contrast on accent colors
**Status:** ✅ Done — 2026-08-18

Brian reported light mode was "very hard to read" right after the toggle shipped. Root cause:
the app's accent text colors (`text-red-400`, `text-amber-300/400`, `text-emerald-400`,
`text-blue-400`, `text-sky-300/400` — used for nearly every section header, label, and badge)
were tuned for readability on a *dark* background. Converting the page background to light
without also darkening these left low-contrast pastel text on white — `text-amber-300` in
particular (the "Edit hole" button) was barely legible.

**Fix:** added theme-aware accent tokens to `styles.css` — `--accent-red`, `--accent-amber`,
`--accent-emerald`, `--accent-blue`, `--accent-sky`. Dark-mode values match the original
Tailwind shades exactly (visual parity, confirmed by toggling back to dark and comparing to
earlier screenshots). Light-mode values are deliberately pushed to ~5.5:1+ contrast against
white (not just the 4.5:1 WCAG AA minimum) rather than the nearest "just passes" shade —
given this is an outdoor golf app fighting sun glare, extra margin seemed worth it over
fine-tuning for subtlety.

**The harder part — reverting text that sits on *other* dark surfaces.** A blanket
find-and-replace across the scoped screens would have been wrong: quite a few accent-colored
labels sit on their own permanently-dark backgrounds that don't follow the theme at all —
the `.golf-header` bar (constant dark green), and several "wash" alert/status cards
(`bg-amber-900/40`, `bg-red-950/40`, `bg-sky-900/30`, etc. — deliberately left dark in the
original toggle work). Putting the new *light-mode* (dark) accent color on those would have
made text on an already-dark background even harder to read, in the opposite direction.
Read through all of `renderFlipSection`/`renderWolfSection`/`renderGameUI` line by line to
map every accent-color usage to whichever background it actually sits on, then reverted the
~32 instances that live inside a permanently-dark container back to fixed (non-token) Tailwind
classes — the header bar, the "ALL SAME COLOR" and "lone flipper" cards, the locked RED/BLUE
team display panels, the Wolf-hole intro/team-confirmed cards. The remaining ~39 stayed
tokenized (they're on the white/light-following cards, which is the actual bug that needed
fixing).

**Tested in a real browser:**
- Zoomed screenshots before/after on the flip screen confirmed the fix visually — "COIN
  FLIPS", "RANDOMIZE ALL", "Edit hole" all went from washed-out pastel to solid, clearly
  readable colors
- Checked the header bar specifically (the first thing reverted) — confirmed it's back to
  matching the original, not now dark-red-on-dark-green
- Walked a full flip-hole lock → RED/BLUE team display → score entry flow in light mode —
  all readable, dark-wash cards still dark-with-light-text as originally designed
- Walked a full Wolf-hole flow (candidate select → wager → partner → locked teams → score
  entry) in light mode — same result, all readable
- Toggled back to dark mode and compared against earlier screenshots — pixel-identical, zero
  regression
- No console errors

---

## Post-launch — admin is a locked-down "delete only" role
**Status:** ✅ Done — 2026-08-18

Brian clarified admin's scope: signing in as admin should go straight to Past Rounds, and
deleting saved rounds should be the *only* thing admin can do — not a superset of editor
(which is how it was built in Milestone 5/6).

**What changed**
- `isEditor()` reverted to `authMode === 'editor'` only — admin no longer inherits
  scorekeeper UI access.
- `renderApp()`: added an unconditional early return for `isAdmin()` that always renders
  `renderSavedGames()` (no `renderEditBar()`), ignoring every other state flag
  (`setupComplete`, `showEditPicker`, `showScorecard`, etc.) — admin can't reach
  scorekeeping UI even if a round happens to be in progress in that browser's `localStorage`.
- `tryLogin()`: admin branch now calls `openSavedGames()` (fetches + renders the list)
  instead of a bare `renderApp()`.
- `initApp()`: a returning admin (page reload, not a fresh login) now also calls
  `openSavedGames()` instead of `renderApp()` — otherwise they'd land on the list-with-loading
  state forever, since only `tryLogin()`/`openSavedGames()` ever trigger the fetch.
- `renderSavedGames()`: header is now role-aware — admin gets a role badge, theme toggle, and
  "Sign out" (no "Back", since there's nowhere for admin to go back *to*); editors visiting via
  the setup screen's "Past rounds" button keep the original "Back" button, unchanged.

**Tested in a real browser:**
- Fresh admin login → lands directly on Past Rounds with the list loading then populated, no
  intermediate setup/login screen
- Reload while signed in as admin → list still loads correctly (this is the bug the
  `initApp()` fix specifically prevents)
- Forced `state.setupComplete = true` / `showEditPicker = true` / `showScorecard = true` via
  console (simulating leftover round data from a prior editor session on the same device) →
  admin still only ever sees Past Rounds in all three cases
- Delete still works end-to-end (confirmed round removed from the list)
- Sign out returns to login
- Editor login (fresh state) confirmed completely unaffected — normal setup screen,
  "Scorekeeper" badge, full scorekeeping access
- No console errors

---

## Post-launch — theme the Past Rounds screens (now admin's only UI)
**Status:** ✅ Done — 2026-08-18

Brian reported the theme toggle appeared on the Past Rounds screen (admin's header) but
didn't visibly do anything, and the page stayed dark regardless of the light choice made at
login. Root cause: `renderSavedGames()`/`renderSavedGameDetail()` were on the original
toggle work's deliberately-deferred list (100% hardcoded `bg-zinc-950`/`text-white`/etc.) —
that was a reasonable call when Past Rounds was just one editor-accessible screen among many,
but became a real bug the moment admin got locked down to *only* this screen (previous
change) with a toggle button now sitting right there implying it should work.

**Fix:** converted both functions to the same token system as the other themed screens
(`bg-[var(--bg)]`, `text-[var(--ink)]`, `text-[var(--accent-red)]`, etc.) — no "dark wash"
sub-cards to worry about here (unlike the flip/wolf sections), so this was a clean,
straightforward conversion. Also fixed a related loose end: the delete button's hover state
used a hardcoded light red (`hover:text-red-300`) that would've been invisible on light
backgrounds — changed to `hover:opacity-70`, which works against any base color.

**Tested in a real browser**, replicating Brian's exact repro: selected light mode on the
login screen, then logged in as admin — Past Rounds now correctly loads in light mode
immediately (not dark). Clicked the toggle → switches to dark correctly. Opened a round's
detail view in both themes → both readable and correct. Deleted a round successfully in
light mode. No console errors.

---

## Post-launch — finish the theming pass (all screens now support light/dark)
**Status:** ✅ Done — 2026-08-18

Finished converting the remaining screens that were deliberately deferred in the original
toggle work: `renderEditPicker`, `renderLiveScorecard`, `renderHoleResultSummary`,
`renderEndScreen`, and `showRulesModal`. Also caught and fixed `showToast()` (the small
transient notification used everywhere), which was hardcoded dark too.

**Scope was clean** compared to the flip/wolf sections — only two spots needed the
"deliberately-dark, don't tokenize" treatment: the amber "result not accepted yet" notice
card in the edit picker, and the current-hole row highlight in the live scorecard table
(`bg-amber-950/40`, changed to `bg-amber-500/15` so it reads as a subtle warm highlight in
both themes rather than a dark smudge on a light table). Everything else in these five
screens sits on plain white/dark cards that already follow the theme correctly.

**One thing the mechanical pass missed:** two `hover:bg-zinc-700` states (on
`GO BACK & EDIT SCORES` and the rules modal's `CLOSE` button) — the base state got tokenized
but the hover variant didn't, since `bg-zinc-700` wasn't in this pass's mapping (an oversight
carried over from not needing it in the first toggle pass). Both fixed to
`hover:bg-[var(--surface-2)]`. Found by a targeted regex sweep for `hover:(bg|text|border)-zinc-`
across the five ranges after the main conversion, not by eyeballing — worth doing that sweep
on any future theming pass too.

**Every screen in the app now responds to the toggle.** Nothing is deliberately deferred
anymore.

**Tested in a real browser**, selecting light mode at login first (matching how the contrast
bug was originally found), then walking through all five screens: Rules modal, live
scorecard (including the current-hole highlight), hole-result summary, a full end screen
(standings, settlement, delta-to-par, hole-by-hole table, skins summary — scrolled through
all of it), and the edit picker (both the normal completed-holes list and the pending-result
notice card, confirmed it correctly stays dark). Toggled to dark mode afterward and spot
checked the edit picker screen — pixel-identical to the original. No console errors.

---

## Live game sync — Viewers pick which in-progress round to follow
**Status:** ✅ Done — 2026-08-18

Brian asked whether multiple games could run at once, and whether Viewer should let someone
pick which live round to follow. Turned out neither worked: round state only ever lived in
one browser's `localStorage`, and `enterViewer()` just re-rendered *that same device's* local
state read-only — a friend on their own phone tapping "Viewer" saw nothing related to anyone
else's round. Multiple simultaneous games technically worked by accident (each device has its
own local state) but were never visible to each other.

**Built a live-game sync layer**, decided with Brian beforehand: viewer auto-polls every ~10s
(no manual refresh button), setup gets an optional "Round name" field so concurrent games are
identifiable in the picker (defaults to course + date if blank), and abandoned live rounds
auto-drop from the picker after ~4h of inactivity (filtered in the list endpoint, not a Blobs
TTL feature).

**New Netlify Blobs store `live-games`**, keyed by a client-generated `gameId`
(`crypto.randomUUID()`, minted at round start and persisted in `state`/localStorage so a
reload doesn't orphan it), with four new functions mirroring the existing `games` store
pattern exactly: `update-live-game` (upsert, server stamps `lastUpdated`), `list-live-games`
(lightweight summaries, filters out anything stale >4h), `get-live-game` (full snapshot),
`delete-live-game` (retracts the pointer — called the instant a round completes, since it's
now permanently in `games` instead and should vanish from the picker immediately rather than
waiting out the 4h window). No admin-token gate on any of these, unlike `delete-game` — a
device publishing or retracting its own in-progress round isn't a destructive action against
someone else's record.

**Editor side:** `pushLiveSnapshot()` fires (fire-and-forget, same pattern as
`saveGameToServer()`) after round start, after `lockFlips()`/`lockWolfTeams()` (so a viewer
sees teams for the current hole without waiting a full hole), and after every accepted hole.
Three round-reset paths (`resetRound()`, `startNewRoundFromEnd()`, `logoutAuth()`) needed a
fix to clear `state.gameId`/`gameName`/`gameStartedAt` — without it, a second round on the
same device would've silently reused the first round's live-games entry.

**Viewer side:** `enterViewer()` now opens a picker (`renderViewerPicker()`, fetches
`list-live-games`) instead of rendering local state. Picking a game (`watchLiveGame()`) shows
`renderViewerWatching()` — current standings, an "if it ended right now" settlement preview,
and hole-by-hole history, all read from the fetched snapshot — and starts a 10s poll
(`startViewerPolling()`/`stopViewerPolling()`, cleared on sign-out or leaving the screen). A
404 mid-watch (round finished or aged out) shows an inline message and stops polling rather
than erroring. The old CSS-overlay "read-only local state" viewer mode (`.viewer-mode` in
styles.css) is gone — viewers never touch the editor's local state at all now.

**Tested in a real browser** with two tabs (editor + viewer) against `netlify dev`: started a
named round as editor, confirmed it appeared correctly in the viewer's picker (name, course,
hole, players); watched it, confirmed teams-locked and hole-accepted updates arrived via the
picker's own poll within ~10s with zero manual refresh (checked current standings, settlement
preview, and hole-by-hole history all updated correctly, in both light and dark mode);
confirmed the "Back" button returns to a freshly-refetched picker and stops polling; confirmed
signing out from the watching screen also stops polling; confirmed deleting the live snapshot
(simulating round completion) makes the round disappear from `list-live-games` immediately and
the watching viewer's next poll shows "This round has ended or is no longer live." and stops
polling itself. Also curl-smoke-tested all four new functions directly (create/list/get/delete
round-trip). No console errors throughout.

---

## Post-launch — one-tap sign out from the Viewer's watching screen
**Status:** ✅ Done — 2026-08-18

Brian noticed that if a live round you're watching ends or disappears, the only way back to
login was "Back" (to the picker) then "Sign out" from there — two taps, not a dead end but not
direct either. Added a "Sign out" button next to "Back" in the watching screen's shared header,
covering all three of its states (loading, error/ended, loaded).

**Tested in a real browser** in both light and dark mode: simulated the "round ended" state and
confirmed Sign out goes straight to the login screen in one tap; confirmed the normal loaded
watching state still lays out correctly with both buttons side by side, no truncation/overlap.
