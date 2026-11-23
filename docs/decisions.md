# Decision Records

> Status of every record: **Proposed** (draft written on 2026-11-18). Mark one **Accepted** once the team has agreed to it at planning. Adjust the Consequences section once you've lived with the decision.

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

## ADR-3: Idle progress from a timestamp; technical debt worked out from what you own

> **Partly superseded by ADR-7 (2026-11-23):** idle progress from a timestamp stays; technical debt is removed from the game.

- **Context:** Idle games produce resources while the tab is closed. The assignment forbids always-on compute and background workers.
- **Decision:** Store `last_settled_at`. Every request first "settles" `rate × elapsed` (capped at 8 h). Debt depends only on owned upgrades, so the rate is constant between actions and the calculation is exact.
- **Alternatives:** Debt that grows over time needs integration and is hard to test. Ticks from the browser are trust-the-client and send far too many requests. A background worker is not allowed.
- **Consequences:** The economy is a set of pure functions and easy to test. The UI animates locally and resyncs with every response.

## ADR-4: Deployment and pipeline

- **Context:** Group resource group in the IE subscription, a pre-created managed identity, GHCR, Container Apps, Static Web Apps.
- **Decision:** `ci.yml` (lint, format, tests with ≥70% coverage per service, image build, pip-audit/npm audit) runs on every PR/push. `cd.yml` runs on main: it calls `ci.yml`, pushes `:<sha>` images, runs `az containerapp update --image`, deploys the UI to SWA with the token it reads through `az`, and checks `/health` for up to about 5 min. OIDC federated credential, no stored Azure password. The initial setup is an idempotent `az` CLI script.
- **Alternatives:** Bicep (credited, but slower to get working than the CLI script, so it's an extra if time allows). Storage static website (the A2 approach): the group assignment requires SWA.
- **Consequences:** Every deploy can be traced to a commit. Migrations run when the new revision starts.

## ADR-5: Monitoring and failure isolation

- **Context:** The assignment needs request logs, a dashboard (count, errors, latency), one SLO, and graceful partial failure.
- **Decision:** JSON request lines on stdout → Container Apps Log Analytics → KQL queries in `monitoring/`, plus an Azure Workbook. SLO: 99% of `GET /games/{game_id}` under 500 ms over 7 days, measured on the `route` field. 2 s timeout on progression → catalog. Errors use a fixed JSON shape, and no stack traces reach the client.
- **Alternatives:** Application Insights would be another Azure service, which is not allowed.
- **Consequences:** Cold starts (about 30–60 s while the DB resumes) will show up in the SLO. We report them honestly and explain them at the review.

## ADR-6: Frontend: React + Vite static build, admin key for the editor

- **Context:** Static UI on SWA. Game-like interactivity. The catalog CRUD is public on the internet.
- **Decision:** Vite + React + TypeScript built to static files, with runtime `config.js` for service URLs. Era themes are pure CSS. Catalog writes need an `X-Admin-Key` header, which the editor asks the user for and keeps in `sessionStorage`.
- **Alternatives:** Plain HTML/JS: fewer tools, but managing state is harder for the shop and editor. Real auth is out of scope (GA §3c).
- **Consequences:** CI also has to lint and build the frontend. The admin key is a GitHub secret that we rotate if it leaks.

## ADR-7: Core loop v1: cash, wages and supervision instead of technical debt

- **Context:** The hand-in moved to December, which leaves time for the game the team actually designed (`game_design_document.md`): cash, 11 staff tiers with wages, quiet quitting, and buildings that give staff a desk. The first spec was a smaller LoC + debt game picked for a 6-day deadline.
- **Decision:** v1 is the core loop in spec v2: LoC is billed into cash, staff cost wages, a tier works remote at 50% until the next stage gives it a desk (100%), and when cash hits $0 paid staff drop to 20% ("quiet quitting"). Technical debt is dropped. Contracts and app launches (v2) and The Big Exit (v3) come after v1 is deployed. Catalog now defines tiers, stages and upgrades; progression snapshots what it needs at purchase.
- **Alternatives:** Keep the LoC + debt game and reskin later: less work, but not the game the team wants. Build the whole GDD at once: contracts and decaying viral income make rates change over time, which breaks the exact offline math and risks the pipeline work.
- **Consequences:** Rates are still constant between actions, but cash can run out mid-way, so settling splits the elapsed time at the moment payroll bounces (spec §4.4). That stays exact and is easy to test. The catalog API and seed data grow from one resource to three.

## ADR-8: Night Shift pixel art; UI in HTML/CSS; art as layered sprites

- **Context:** The team compared four art directions as real, buildable game screens (`dist/devolution-direction-pick/`). Paperwork and Pocket Studio lost their identity when drawn as real sprites; Warm Cozy and Night Shift are the same style with a different palette. A research test showed Claude draws small props well in code, but full rooms come out flat compared with cleaned-up generated images.
- **Decision:** Night Shift (dark, rainy, CRT-lit pixel art; chill and quietly bleak). UI chrome is HTML/CSS with colours in one palette file. The scene is a 480×270 native canvas scaled by whole numbers, built from a background per stage, a station sprite per supervised tier and small sprite sheets (spec §9). Props, stations and icons are drawn in code; stage backgrounds and characters come from generated images snapped to the pixel grid and palette, then cleaned by hand. Every AI asset is logged in `AI_USAGE.md`.
- **Alternatives:** One generated image per stage (can't change when staff are added). Everything hand-drawn (most consistent, too slow). CSS-only eras from the first spec (no room that grows).
- **Consequences:** Code never waits for art (placeholder boxes of the right size). A new tier needs its art and one layout entry, no code change. The art pipeline is extra work the first spec avoided, so it runs alongside the pipeline work, never ahead of it.
