# Decision Records

Status on 2026-11-30, checked against what runs on `main`. There is no ADR-7 or ADR-8. Six records are in force; ADR-3 is kept for the history.

| ADR | Status | Note |
| --- | --- | --- |
| ADR-1 Two services | Accepted | Since ADR-9, progression also reads the catalog's content when it checks a save, not only when the player buys something. |
| ADR-2 Storage | Accepted | |
| ADR-3 Economy settled from a timestamp | Superseded by ADR-9 | The Release 1 rules. The browser now runs the simulation and progression bounds each save. |
| ADR-4 Deployment and pipeline | Accepted | `provision.sh` is still the setup; the same resources were later described in Bicep (`infrastructure/azure/main.bicep`, #69). CD also runs the smoke test after the health gate. |
| ADR-5 Monitoring and failure isolation | Accepted | |
| ADR-6 Frontend | Accepted | The admin key is a Container Apps secret (`admin-key`), not a GitHub secret; rotation is in [`leaked-secret.md`](leaked-secret.md). |
| ADR-9 Studio tycoon (v3) | Accepted | |

## ADR-1: Two services: progression and catalog

- **Context:** The assignment requires exactly two services, each with its own database. The game has two kinds of data that change for different reasons: player saves change all the time, and the upgrade catalog rarely changes and is edited by designers.
- **Decision:** `progression` owns game state and every economy calculation. `catalog` owns upgrade definitions and their CRUD. Progression calls catalog over HTTP only when the player buys something. The browser reads the shop straight from catalog.
- **Alternatives:** Splitting by "game API" vs. "stats/leaderboard" gives a second service with no real job. Splitting frontend-BFF vs. backend means one service does almost nothing.
- **Consequences:** Coding and idle production keep working when catalog is down (partial failure). Purchases need catalog, so they fail fast with a clear message. Prices are checked twice (UI estimate, server decides).

## ADR-2: Storage: Azure SQL serverless, pymssql + plain SQL, home-made migration runner

- **Context:** The assignment fixes Azure SQL serverless (SQL Server locally). The Docker images must stay small and simple, and every member has to be able to explain the data layer.
- **Decision:** pymssql (installs as a ready wheel, no ODBC driver), handwritten parameterised SQL, numbered `.sql` migrations applied at startup by a small runner that records them in `schema_migrations`. Retry with backoff while the serverless DB resumes.
- **Alternatives:** SQLAlchemy + Alembic + pyodbc: standard, but heavier images (ODBC driver) and more moving parts for two small tables.
- **Consequences:** We write the SQL by hand, so tests must cover the repositories. `UPDLOCK` gives us row locking for purchases explicitly.

## ADR-3: Economy: cash, wages and supervision, settled exactly from a timestamp

- **Context:** Idle games produce resources while the tab is closed, and the assignment forbids always-on compute and background workers. The game the team designed ([Release 1 design](https://github.com/Kiril-P/devolution/blob/197b951/game_design_document.md)) has cash, 11 staff tiers with wages, quiet quitting, and buildings that give staff a desk. The first draft of this record used a smaller LoC + technical-debt game, picked when the hand-in looked 6 days away.
- **Decision:** Store `last_settled_at`; every request first settles the elapsed time (capped at 8 h). The core loop (spec rev 2 §4): LoC is billed into cash, staff cost wages, a tier works remote at 50% until a stage gives it a desk (100%), and when cash hits $0 paid staff drop to 20% ("quiet quitting"). Rates change only on actions, so settling is closed-form; when cash runs out mid-way, it splits the elapsed time at that moment. Technical debt is dropped. Contracts, app launches and The Big Exit wait for later releases (spec §10).
- **Alternatives:** Keep the LoC + debt game: less work, but not the game the team wants. Build the whole design at once: contracts and decaying viral income change rates over time, which breaks the exact offline maths and puts the pipeline work at risk. Ticks from the browser: trust-the-client and far too many requests. A background worker: not allowed.
- **Consequences:** The economy is a set of pure functions and easy to test, including the payroll split. The UI animates locally and resyncs with every response. The catalog API and seed data grow from one resource (upgrades) to three (stages, tiers, upgrades); progression snapshots what it needs at purchase.

## ADR-4: Deployment and pipeline

- **Context:** Group resource group in the IE subscription, a pre-created managed identity, GHCR, Container Apps, Static Web Apps.
- **Decision:** `ci.yml` (lint, format, tests with ≥70% coverage per service, image build, pip-audit/npm audit) runs on every PR/push. `cd.yml` runs on main: it calls `ci.yml`, pushes `:<sha>` images, runs `az containerapp update --image`, deploys the UI to SWA with the token it reads through `az`, and checks `/health` for up to about 5 min. OIDC federated credential, no stored Azure password. The initial setup is an idempotent `az` CLI script.
- **Alternatives:** Bicep (credited, but slower to get working than the CLI script, so it's an extra if time allows). Storage static website (the A2 approach): the group assignment requires SWA.
- **Consequences:** Every deploy can be traced to a commit. Migrations run when the new revision starts.

## ADR-5: Monitoring and failure isolation

- **Context:** The assignment needs request logs, a dashboard (count, errors, latency), one SLO, and graceful partial failure.
- **Decision:** JSON request lines on stdout → Container Apps Log Analytics → KQL queries in `monitoring/`, plus an Azure Workbook. SLO: 99% of `GET /saves/{save_id}` (was `GET /games/{game_id}` before ADR-9) under 500 ms over 7 days, measured on the `route` field. 2 s timeout on progression → catalog. Errors use a fixed JSON shape, and no stack traces reach the client.
- **Alternatives:** Application Insights would be another Azure service, which is not allowed.
- **Consequences:** Cold starts (about 30–60 s while the DB resumes) will show up in the SLO. We report them honestly and explain them at the review.

## ADR-6: Frontend: React + Vite static build, Night Shift pixel art, admin key for the editor

- **Context:** Static UI on SWA. Game-like interactivity, and a room that should visibly grow with the company. The catalog CRUD is public on the internet.
- **Decision:** Vite + React + TypeScript built to static files, with runtime `config.js` for service URLs. Look: Night Shift (dark, rainy, CRT-lit pixel art). UI chrome is HTML/CSS with colours from one palette file. The scene is a 480×270 native canvas scaled by whole numbers, built from a background per stage, a station sprite per supervised tier and small sprite sheets (spec §9), with placeholder boxes until the art exists. Catalog writes need an `X-Admin-Key` header, which the editor asks the user for and keeps in `sessionStorage`.
- **Alternatives:** Plain HTML/JS: fewer tools, but managing state is harder for the shop and editor. CSS-only themes per stage: no room that grows. One generated image per stage: can't change when staff are added. Real auth is out of scope (GA §3c).
- **Consequences:** CI also has to lint and build the frontend. Code never waits for art, and a new tier needs only its art and one layout entry. The art pipeline is extra work, so it runs alongside the pipeline work, never ahead of it. The admin key is a Container Apps secret that we rotate if it leaks ([`leaked-secret.md`](leaked-secret.md)).

## ADR-9: Studio tycoon (v3); the browser runs the rules, progression checks each save

- **Context (2026-11-26):** The team wanted the game to move from a Cookie Clicker loop to a developer-tycoon game: contracts, bugs, a team to manage and apps of your own on a real calendar (`docs/game-design-v3.md`). That design is 3-4× bigger than the Release 1 rules, which existed twice (TypeScript and Python) with parity tests, five days before the hand-in.
- **Decision:** One simulation, in TypeScript in the browser (`frontend/src/game/tycoon.ts`). progression stores each save and runs `validate_transition(prev, next, elapsed, content)`: pure Python rules that reject any save that couldn't have been reached by playing (prices, gates, time, LOC and cash bounds). catalog stores every definition as JSON rows of one `definitions` table, with per-kind validation, so the editor can rebalance the whole game. The old tables are dropped by new migrations.
- **Alternatives:** (B) port the whole simulation to Python with parity tests, as before: most correct, about twice the work. (C) browser only, progression keeps a blob: fastest, but no server-side rules worth testing.
- **Consequences:** The server can't replay a save exactly, only bound it, so a careful cheater could still play slightly better than possible; it can never conjure money, staff, upgrades or time. Old games are lost. The validator is checked against real autosaves recorded from the engine (`frontend/scripts/record-transitions.ts`). The SLO route becomes `GET /saves/{save_id}`.
