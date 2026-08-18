# Deployment reference

How to deploy BadDadz Flip, in one place. The step-by-step narrative of *why* each piece
exists is in [`MILESTONES.md`](./MILESTONES.md) — this doc is just the reference version:
what to run, in what order, when you need to ship a change.

## Where production lives

- **Netlify account:** `brian.j.bent@gmail.com`, team **`bent`** — this is Brian's own
  Netlify login, but a **different account/team than whatever hosts the original
  pre-existing page** mentioned at the start of this project. Don't assume they're the same.
- **Site name:** `badz-flip-dev` (site id `9149e526-dc1a-44f0-9ed0-4b1ff65bfa1a`)
- **Live URL:** https://badz-flip-dev.netlify.app/
- **Admin dashboard:** https://app.netlify.com/projects/badz-flip-dev
- **Deploy mechanism:** manual (`netlify deploy --prod`), **not** continuous deploy from
  GitHub — pushing to `main` on GitHub does **not** automatically update the live site. You
  have to explicitly deploy (see below) after pushing.

This site was originally created as a throwaway for local Blobs testing (Milestone 1) and
later promoted to production (Milestone 7) rather than replacing whatever was already live —
that was a deliberate choice made with Brian, not a default.

## One-time setup (already done, kept here for reference / a fresh machine)

1. Install the Netlify CLI as a project devDependency (already in `package.json`):
   ```
   npm install
   ```
2. Log in to the Netlify account that owns the `badz-flip-dev` site:
   ```
   npx netlify login
   ```
   This opens a browser to authorize. Confirm you're on the right account/team afterward:
   ```
   npx netlify status
   ```
   Should show Team: `bent` and (once linked) Current project: `badz-flip-dev`.
3. Link this local folder to the site (only needed once per machine/checkout):
   ```
   npx netlify link
   ```
   Pick `badz-flip-dev` from the list. This writes `.netlify/state.json` (gitignored).

## Deploying a change

1. Test locally first — see [`MILESTONES.md`](./MILESTONES.md) for the general pattern:
   ```
   npx netlify dev
   ```
   Confirm the app and any changed functions work at `http://localhost:8888/`.
2. Commit and push to GitHub as usual (`git add`, `git commit`, `git push`) — this updates
   the repo but, per above, **does not** touch the live site by itself.
3. Deploy to production:
   ```
   npx netlify deploy --prod
   ```
   This bundles `netlify/functions/*.mjs` and uploads the static files (per `netlify.toml`'s
   `publish = "."`). Takes about 10 seconds. Watch for `Deploy is live!` and the
   `Production URL` line in the output.
4. Spot-check the live site — at minimum, load the root URL and hit one function:
   ```
   curl -s -o /dev/null -w "%{http_code}\n" https://badz-flip-dev.netlify.app/
   curl -s https://badz-flip-dev.netlify.app/.netlify/functions/ping
   ```

## Environment variables

- `ADMIN_TOKEN` is the only one this app needs beyond Netlify's built-ins. It must be
  **identical** in two places:
  - Locally: `.env` at the repo root (gitignored — never committed)
  - Production: set via `netlify env:set ADMIN_TOKEN <value>` (all contexts), or in the
    dashboard under Site settings → Environment variables
- The value embedded in `index.html` as the client-side `ADMIN_TOKEN` constant (used for the
  admin login flow) must also match. If you ever rotate this token, update all three places:
  `.env`, the Netlify env var, and the constant in `index.html` — then redeploy.
- To check what's currently set on the live site: `npx netlify env:list`
- To change it: `npx netlify env:set ADMIN_TOKEN <new-value> --force`, then
  `npx netlify deploy --prod` (env var changes need a redeploy to take effect on the live
  deploy, per Netlify's own output when you set one).

## Known gotcha: site-wide access gate

The `badz-flip-dev` site's Netlify account plan (`nf_team_dev`) defaults new sites to
**SSO-gated visitor access** — every request, including the plain HTML page, redirects
through a Netlify login page. This is an account-tier default, not something this project's
code or `netlify.toml` controls, and it isn't a documented per-site API toggle.

If the live site ever starts redirecting to `app.netlify.com/edge-access...` instead of
loading normally:
1. Go to the site's dashboard → **Site configuration → Visitor access** (or similar, wording
   may vary by Netlify's UI at the time).
2. Make the site public / disable the access restriction.
3. Give it a minute — there's sometimes a brief edge-cache propagation delay right after
   changing this, where the very next request or two may still redirect before it settles.

## Rolling back

Netlify keeps every previous deploy. From the dashboard (Admin URL above) → **Deploys**, pick
an earlier one and **Publish deploy** to roll back instantly — no redeploy from source needed.
