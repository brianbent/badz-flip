# Project Context for Claude

## Environment & Tooling
- This project uses **uv** for Python environment and dependency management — NOT pip, conda, poetry, or pipenv.
- Do not suggest `pip install`, `conda activate`, `python -m venv`, or similar. Use uv equivalents instead.
- Python version is pinned via `.python-version` (currently 3.13) — do not change without asking.

## Common commands to use
- Add a dependency: `uv add <package>`
- Add a dev dependency: `uv add --dev <package>`
- Remove a dependency: `uv remove <package>`
- Run a script: `uv run <script.py>`
- Run any tool (server, tests, etc.): `uv run <command>`
- Sync environment from lockfile: `uv sync`
- Install/pin Python version: `uv python install <version>` / `uv python pin <version>`

## Shell notes
- I use **zsh** on macOS. Package extras like `uvicorn[standard]` must be quoted
  (e.g. `uv add "uvicorn[standard]"`) or zsh will error with "no matches found."

## Project structure
- `pyproject.toml` — dependency + project config (source of truth)
- `uv.lock` — exact locked versions, do not edit manually
- `.venv/` — managed entirely by uv, never touch directly or suggest activating manually

## Testing conventions
- Every phase/milestone of work gets its own pytest file in `tests/`, named `test_<phase>_<subject>.py` (e.g. `test_phase1_nol8_service.py`), that automates whatever verify/curl steps were done by hand for that phase.
- Standalone components (a single FastAPI app with no other running process involved) are tested in-process with `fastapi.testclient.TestClient` — no live server needed.
- Cross-process behavior (proxy + a separate enforcement service, fail-closed-when-killed, etc.) can't be faked in-process — those tests hit real ports via `requests`/`httpx` and assume the relevant services are already running.
- Run the suite with `uv run pytest` (or `-v` for verbose). `pyproject.toml` sets `testpaths = ["tests"]` and `pythonpath = ["."]` so root-level scripts import cleanly from test files.

## Preferences
- I'm a Python beginner. Prefer clear, well-commented code and explain new concepts briefly when introducing them.
- When suggesting new dependencies, explain what they're for before adding them.

## Git workflow
- Commit directly to `main` — no feature branches required for day-to-day work
- Use conventional commit messages: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`
- Keep commits atomic — one logical change per commit, not one giant commit per session
- Before committing, show me a summary of the diff and wait for my go-ahead
- If a change is large or higher-risk, create a branch and open a PR instead of committing straight to main — ask me first if you're unsure which this is
- Never push to GitHub unless I explicitly say so, or you flag that pushing seems warranted and I agree

## When to just ask, not assume
- If a change touches more than ~3 files or feels architecturally significant, pause and ask before proceeding
- If tests fail, stop and report — don't try to force a commit anyway
