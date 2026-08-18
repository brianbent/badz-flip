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
