# DEVOLUTION: Technical Spec (the contract between workstreams)

> Change this file through a PR that the owners of every affected workstream review. Code that disagrees with this spec is a bug in one or the other: fix whichever is wrong, in the same PR.
>
> **Spec revision 3 (2026-11-26).** This replaces revision 2 (the Cookie Clicker core loop and the contracts prototype). The game is now the studio tycoon in `docs/game-design-v3.md`: two currencies, contracts, bugs and a code-quiz minigame, custom apps with a revenue curve, a calendar from 2000 with historical rivals, and four upgrade categories. **The rules run in the browser; progression stores each save and checks every one it receives** (ADR-9). Why: `docs/decisions.md` ADR-9.

## 0. The game in one paragraph

It is 1 January 2000. You are one developer in a basement with $2,000. Clicking **WRITE CODE** and your hired team write **lines of code (LOC)** into your projects. Client **contracts** pay a fixed sum on delivery; your own **apps** (size, genre × topic, platforms, features, business model) earn money for months or years after launch and then fade. **Bugs** appear while a project is coded; you squash them in a short code quiz, or the team does once you buy QA Automation. Money hires staff (salaries are paid on the 1st of every month; run dry and the team strikes), buys R&D, training, DevOps and office upgrades, and moves the studio from the Basement to Orbital HQ. The calendar runs 1.5 seconds per in-game day while the tab is open, unlocks platforms and features on their real dates, and launches parody rivals (Facelog, Disgord, DoorDish…) that compete with your apps. The tone stays quiet, dark and a little bleak.

## 1. Architecture

```
 Browser (static UI on Azure Static Web Apps: <prefix>-ui)
   │  runs the whole simulation (frontend/src/game/tycoon.ts)
   │  fetch() with CORS, origin = the SWA URL only
   ├──────────────► progression  (Container App <prefix>-progression, FastAPI)
   │                    │  owns DB <prefix>-progression-db: one row per save
   │                    │  checks every save it receives (app/domain/saves.py)
   │                    │  HTTP (timeout 2 s) GET /content, cached 60 s
   │                    ▼
   └──────────────► catalog      (Container App <prefix>-catalog, FastAPI)
                        owns DB <prefix>-catalog-db: every v3 definition
```

- Exactly **two** services, one container each, one database each. Neither service connects to the other's database.
- **catalog** owns *definitions*: roles, offices, upgrades, genres, topics, platforms, features, contract templates, rivals, market events, quiz questions, achievements and the balance numbers. Designers edit them in the editor page. **progression** owns *saves* and decides whether each new save could have been reached from the last one by playing by the rules.
- The browser reads definitions from catalog (falling back to a cached or bundled copy) and its save from progression. It plays locally and sends the save every 10 s and when the page is hidden. Progression fetches the definitions from catalog to check saves, caches them for 60 s, and falls back to the last good copy or a bundled default, so a catalog outage never stops play. During the initial cold start the browser shows a quiet "Catalog waking up: using saved definitions. Purchases stay enabled." note (not a toast), so the player can buy immediately while catalog starts; it asks again after 15 s, 30 s, then every 60 s. A later outage shows "Catalog offline: using saved definitions." instead. The note goes when catalog answers. While catalog answers, the game checks it once a minute (visible tab only), so an outage that starts mid-session shows the note too (`CatalogNote.tsx`, `useTycoon.ts`).
- Each service is layered: `api/` (FastAPI routes) → `domain/` (pure functions, no I/O: **this is the "core logic" the 70% coverage applies to**) → `repo/` (SQL), plus `clients/` (outgoing HTTP, progression only).

## 2. Stack (pin exact versions in `requirements*.txt` / `package-lock.json`)

| Part | Choice |
|---|---|
| Services | Python 3.12, FastAPI, uvicorn, pymssql, httpx (progression), pydantic v2 |
| Tests | pytest, pytest-cov, `fastapi.testclient`; repos replaced with in-memory fakes in unit tests |
| Lint/format | ruff (`ruff check`, `ruff format --check`) |
| Dependencies | `requirements.txt` = runtime only (goes in the image); `requirements-dev.txt` = `-r requirements.txt` + test/lint tools (CI installs this) |
| Security scan | pip-audit, npm audit, and Bandit SAST (recommended by the assignment) |
| Frontend | Vite + React + TypeScript, built to static files; eslint + prettier; vitest |
| Local DB | `mcr.microsoft.com/mssql/server:2022-CU28-GDR1-ubuntu-22.04` in Docker Compose and the progression SQL tests in CI |
| Images | `ghcr.io/<owner>/devolution-progression:<sha>`, `ghcr.io/<owner>/devolution-catalog:<sha>`, built with `provenance: false` |

## 3. Shared conventions (both services)

**Environment variables**

| Var | Service | Example (local) |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | both | `progression-db`, `1433`, `progression`, `sa`, from `.env` |
| `DB_AUTO_CREATE` | both | `true` in compose only: create `DB_NAME` on a fresh server. Never set in Azure. |
| `CORS_ORIGINS` | both | `http://localhost:5173` (comma-separated) |
| `CATALOG_URL` | progression | `http://catalog:8000` |
| `CATALOG_TIMEOUT_SECONDS` | progression | `2` |
| `CATALOG_ADMIN_KEY` | catalog | from `.env`; required for POST/PUT/DELETE |
| `LOG_LEVEL` | both | `INFO` |
| `APP_BUILD` | progression | unset locally (`dev`); CD sets the deployed commit's short SHA, recorded on every telemetry event |
| `VITE_BUILD` | frontend (build time) | unset locally (`dev`); CD sets the same short SHA for the UI bundle |

In Azure, `DB_PASSWORD` and `CATALOG_ADMIN_KEY` are Container App secrets (`secretref:`), set from GitHub secrets. Nothing secret goes in the repo or the image. Commit `.env.example` and keep `.env` in `.gitignore`.

**Health:** `GET /health` → `200 {"status":"ok","db":"ok"}` when `SELECT 1` succeeds within 3 s. Otherwise `503 {"status":"degraded","db":"unavailable"}`. Never report healthy when the DB can't be reached.

**Request log:** exactly one JSON line per request on stdout, at INFO, from middleware. **No request bodies, no headers.**
```json
{"svc":"progression","method":"GET","path":"/saves/4f1c…","route":"/saves/{save_id}","status":200,"duration_ms":12.4}
```
`route` is the path template, which is what the SLO query groups by.

**Errors:** every non-2xx response has the body `{"error":"<snake_code>","message":"<human sentence>"}`. A catch-all handler turns unexpected exceptions into `500 {"error":"internal","message":"Something broke on our side."}` and logs the traceback to stderr (not to the client). It runs inside the CORS middleware, so the browser can read the error. Validation errors are `422 validation_error`. Database connection failures and timeouts (including Azure SQL resume errors 40613, 20002, 20003) return `503 {"error":"db_unavailable","message":"The database is waking up. Try again in a minute."}`; the browser treats it like any other 503 (retry with backoff).

**Migrations:** `services/<svc>/migrations/NNNN_description.sql`, applied in order at startup by `app/migrate.py`. It records applied versions in `schema_migrations(version INT PRIMARY KEY, applied_at DATETIME2)`, applies each file in a transaction, and retries the DB connection with backoff for up to about 90 s (Azure SQL serverless resume, errors 40613 / 20002 / 20003). **Never edit a migration that has been merged. Add a new one.**

**Container:** `python:3.12-slim`, pinned to an exact tag and digest, `COPY requirements.txt` then `COPY app/ migrations/` (no `COPY . .`), runs as non-root user `app`, listens on **8000**.

## 4. Game rules

The design and its reasoning are in `docs/game-design-v3.md`. The rules are code, not prose:

| Part | Where |
|---|---|
| Shapes of a save and of the definitions | `frontend/src/game/model.ts` |
| Default definitions and balance numbers (catalog's seed) | `frontend/src/game/content.ts` |
| Calendar, prices, gates, effects, LOC/s | `frontend/src/game/rules.ts` |
| Time passing and every player action | `frontend/src/game/tycoon.ts` |
| App cost, bugs, appeal, review, revenue curve | `frontend/src/game/apps.ts` |
| Popularity, events, trends, saturation, rivals | `frontend/src/game/market.ts` |
| Deterministic randomness (`hash(seed, …)`) | `frontend/src/game/rng.ts` |
| The server's check of a save | `services/progression/app/domain/saves.py` |

**Fixed rules** (the rest is data in catalog):
- **Time:** 1 in-game day = `seconds_per_day` real seconds (1.5). Months have 30 days, years 360. Day 0 is 1 January 2000. The calendar only moves while the tab is open, visible and not paused. Each tick simulates at most 1 s; `advance()` steps half a day at a time.
- **LOC:** a click writes `loc_per_click` = `(click_loc + click_add) × click_mult + click_team × team LOC/s` (`click_team` upgrades make each click also write a share of a second of the team's output, so clicking keeps up all game). Clicks and the team's LOC/s are split over unfinished projects by each project's `priority` (0 Pause, 1 Low, 2 Normal, 3 High = its weight; a full project passes its share on). With nothing to fill, or every open project paused, LOC goes to the bank, which the player can pour into a project. `save.focus` is no longer used and is always `null`; progression accepts a project's `priority` only as a whole number 0–3 (it is optional, so older saves still pass).
- **Money:** contracts pay on delivery (×0.7 late, −15% per open bug down to 25%); apps pay continuously (paid apps also take 25% of their lifetime revenue at launch). Salaries are charged when the month index passes `paid_month`. Cash below $0 with staff = strike (team output ×0.25).
- **Desks:** each office has `desks` (people there write at full speed) and `remote` seats (people working from home write at `remote_output`, 50%). The team limit is `desks + remote`; the founder takes neither. Desks go to the most LOC/s per person first, ties by role order (`deskSplit()`). Staff in a role catalog has since deleted take no desk and do nothing.
- **Bugs:** bug *i* of *n* appears when progress passes `(i ± jitter)/(n+1)`. A right quiz answer fixes one (every third in a row fixes a bonus one); a wrong one locks that project's quiz for 10 s. QA Automation fixes one bug every `autofixSeconds()`, in the highest-priority project with open bugs. **Bug duty** (`save.bug_duty`: 0, 0.25, 0.5, 0.75 or 1, set in the Team window) moves that share of every role from code to bugs while bugs are open, at `dutyFixRate()` bugs per second (each person one bug per `fix_seconds`, half speed before QA Automation); with bugs open and no project able to take code, the whole team is on duty. Both fix in the same order and share `save.autofix` as their timer. Progression accepts `bug_duty` only as one of those five numbers (it is optional, so older saves still pass).
- **Hiring opens by hand:** nobody can be hired until the studio has delivered `HIRE_AFTER_CONTRACTS` (3) contracts (`rules.ts` `hireBlock`, mirrored in `saves.py`). The founder codes the opening alone; a team hired before this rule existed may stay, but can't grow until then.
- **Randomness** is always `hash(seed, …)` of the save's seed, never `Math.random()`, so a save always plays out the same way.
- **Levels:** the studio level (`levelOf(xp)`) is the main gate. Every role, office, upgrade and R&D unlock (genre, topic, platform, feature) has a `level`; whole categories open at `balance.system_levels` (`rnd`, `market` for the Market and research, `devops`, `training`, `sequels`), apps at `balance.apps.small.level`, and the gate of an item is the higher of its own level and its category's. A `year` gate stays only on real history. Content without these fields (older catalog rows, cached copies) counts as level 1. The unlock table is in `docs/game-design-v3.md` §6.8.
- **Balance:** `SIM=1 npx vitest run src/game/balance.sim.test.ts` plays three bot profiles and prints the pacing. `src/game/appsVsContracts.test.ts` (always on) keeps an app's lifetime revenue per LOC within range of a same-tier contract's pay: a plain app 0.35-1.5×, one with fitting features at least 0.6×, and the best designed one 2-12×. The lower plain-app floor reflects the 15% compound must-have penalty.
- **Features and must-haves:** a feature adds `FIT` appeal (Great +12%, Good +6%, neutral 0, Bad −8%; `apps.ts`, mirrored in `saves.py`). A must-have (`expected_from`) costs `missing_expected` (currently 0.85, a 15% loss) per missing one from that year; the market panel lists it once the feature is released, at most 2 years ahead, for every app or a genre the player owns (`market.ts` `mustHaves`), and the game adds a headline when expectations begin.

**How progression checks a save** (`validate_transition(prev, next, elapsed_seconds, content)`, every rule its own function with a test):
- **Shape and identity:** types, finite numbers, version 3, same id and seed, `serial` never goes down.
- **Time:** the day never goes back and moves at most `elapsed / seconds_per_day × 1.25 + 2` days. `paid_month` equals the month index of `next.day`.
- **Purchases:** upgrades, unlocks, research, achievements and offices only grow. Each new one exists, passes its gate (year, level including its category's `system_levels`, prerequisite, role count) and is paid. Hires are paid, gated and fit the office (`desks + remote`). Entries the catalog has since deleted may stay; only new entries must exist, and staff in a deleted role only fails if that count went up.
- **Contracts:** a new offer has at least its tier's `floor_loc` (one 200-LOC tutorial offer while `tutorial_offered` was false) and pays at most `loc × rate(day) × premium × events`. Contracts offered and delivered between two saves are bounded by the code actually available.
- **Apps:** a new app's code is its exact `appLoc()`, on its project's `base_loc` when it has one (`appBase()`: at least the fixed size for its year, at most `target_seconds` of the studio's best output between the saves; a project's and its app's `base_loc` never change, and older ones without it use the fixed size). Its appeal, review and lifetime revenue are at most the best case for its spec and open bugs (mirrors `quote()`). Earned revenue follows the best case of the revenue curve. Known projects and apps keep their fixed numbers; `0 ≤ fixed ≤ bugs` and `fixed` never decreases.
- **LOC:** written code ≤ the team's best output for the in-game time that passed (the bigger team, with the bigger office's desks given to the best coders and the rest at `remote_output`) (plus one extra person per role for hires let go inside the interval) + 30 clicks/s, where click time is capped at the in-game time plus 10 minutes of paused clicking.
- **Cash:** `next.cash ≤ prev.cash − spending − payroll + contract payouts + app revenue (+ the $10,000 achievement reward)`. Payroll charges everyone on both saves' teams `min(months × salary, cheapest rehire)`.
- **XP and stats:** XP grows at most by the delivered contracts and the exact `xpForApp()` of new apps. `apps_shipped` grows by exactly the new apps, `clean_ships` by at most the bug-free ones, and bug-fix counts by at most the fixes that happened.

The fixtures in `services/progression/tests/fixtures/` keep the two copies honest (`README.md` there says how to regenerate them):
- `engine_transitions.json`: real autosaves recorded from the engine by `frontend/scripts/record-transitions.ts`. Every one must be accepted.
- `engine_transitions_stress.json`: hires let go between saves, paydays and cancelled projects. Every one must be accepted.
- `engine_quotes.json`: 360 engine quotes. Python's bounds must never be below them.

**Change the engine → re-record the fixtures and run progression's tests.** A rule that drifted shows up as a failure there, before it refuses a real player's save.

## 5. API: catalog

GET is public; POST/PUT/DELETE need `X-Admin-Key` (401 `admin_key_required` first, before anything else).

| Request | Response |
|---|---|
| `GET /content` | 200: the whole `Content` object (`balance` plus one list per kind, each sorted by `display_order`, then id) |
| `GET /definitions/{kind}` | 200: the items of one kind |
| `GET /definitions/{kind}/{id}` | 200: one item (the balance's id is `default`) |
| `POST /definitions/{kind}` | 201: the item; 409 `definition_exists`; 405 for `balance` |
| `PUT /definitions/{kind}/{id}` | 200: the item (its `id` must match the URL) |
| `DELETE /definitions/{kind}/{id}` | 204; 405 for `balance` |

Kinds: `balance`, `role`, `office`, `upgrade`, `genre`, `topic`, `platform`, `feature`, `contract`, `rival`, `event`, `challenge`, `achievement`. An unknown kind is 404 `unknown_kind`; a missing item 404 `definition_not_found`; a bad item 422 `validation_error` with one sentence naming the field. Validation (`app/domain/catalog.py`, `definition_problem`) mirrors `model.ts` exactly: every key required, no unknown keys, finite numbers, ranges, and cross-field rules.

## 6. API: progression

| Request | Response |
|---|---|
| `POST /saves` | 201 `{id, revision: 1, save}`: a new game; the server picks a uuid4 id and a random 32-bit seed |
| `GET /saves/{id}` | 200 `{id, revision, save}`; 404 `save_not_found` |
| `PUT /saves/{id}` with `{revision, save}` | 200 `{id, revision}` (revision + 1) when the save passes `validate_transition` |
| | 409 `stale_revision` `{revision, save}`: another tab saved first |
| | 422 `rejected_save` `{message, problems, revision, save}`: the browser continues from the stored save |
| | 413 `payload_too_large` above 1 MB |
| `GET /telemetry/summary?since=<ISO time>&game=<key>&build=<build>&include_smoke=1` | 200: balancing numbers over the events since then (all without `since`), of one game or all, of one build or all, at most 50 000 rows (`truncated: true` when it hit that); smoke-test games are left out (`smoke_games` counts them) unless `include_smoke=1` |
| `GET /telemetry/events?type=&game=<key>&build=<build>&since=&after=<id>&limit=<1-5000>` | 200 `{events, next}`: raw events oldest first; pass `next` as `after` for the next page (`null` on the last) |
| `POST /telemetry/client` `{save_id, session, build, events: [{type, ms_ago, data}]}` | 202 `{stored}`; 404 no such save; 413 over 32 KB; 422 a type not on the list, data that isn't flat and small, or a `build` that isn't 1-40 of `A-Z a-z 0-9 . _ -`; 429 over 120 events a minute for one game |

`elapsed_seconds` is the server's clock minus the stored `updated_at`; the update runs in one transaction with the row locked. The browser keeps the revision it was given and sends it back; on 409 or 422 it replaces its game with the returned save and says so.

**Balancing telemetry** (#126, for the balance pass #66). The browser sends nothing extra. `app/domain/telemetry.py` compares the stored save with each one progression accepts and writes the differences to `save_events` as events: `level_up`, `office_moved`, `hired` / `let_go` (per role), `upgrade_bought`, `unlock_bought`, `researched`, `achievement`, `contract_delivered`, `app_shipped` (size, genre, topic, model, review, lifetime…), `strike_started` / `strike_ended`, and a `month` snapshot (bank, LOC written, money earned…) once per in-game month. A new game adds `game_started`; a 422 adds `save_rejected` with up to 5 of its problems. Every event also records cash, XP, office, team size, in-game day and level. Rows never hold a save id (the id is the only key to a game): `game` is the first 12 hex digits of its sha256. Events are written after the save, best-effort: if that fails, the response doesn't change and stderr gets one warning naming only the error type.

**Playtest telemetry** (the browser's own events). The saves also give `project_started` (a contract taken or an app begun: kind, tier, LOC) and `project_cancelled` (a project that left the list unfinished, with how much was done). What a save can't show, the game sends itself with the http engine (`frontend/src/telemetry/client.ts`): `session_start` (viewport), `session_ping` every minute and `session_end` when the tab closes (seconds active, idle and hidden; active means input in the last 30 s), `window_opened` (each window, Upgrades tab and dialog), `tutorial_step` (each new onboarding hint), `client_error` (uncaught errors and rejections, each once) and `save_problem` (offline, rejected, stale). It batches them every 30 s and when the tab hides, and each batch names its bundle's `build` (`VITE_BUILD`, `dev` without it). Progression only takes the types on its list, flat data with at most 12 fields and 200-character strings, for a save that exists; it stores them under the same `game` key, at the stored save's day and level, with `session` in `data`. A tester's key is `sha256(localStorage["devolution.v3.gameId"])[:12]`.

**Builds.** Every stored event, from a save or from the browser, has `build` in `data`: the build of progression that stored it, the deployed commit's short git SHA (CD sets `APP_BUILD` on the container app and `VITE_BUILD` for the UI build in the same run, so the two normally match), or `dev` locally. A browser batch whose `build` differs (a tab still running an older bundle) also stores `client_build`. The browser can't set `build`, `client_build`, `smoke` or `session` in an event's data. The deploy smoke test sends `X-Devolution-Smoke: 1`; on `POST /saves` that adds `smoke: true` to the new game's `game_started` and changes nothing else.

The two `GET /telemetry/…` endpoints are public and read-only (the rows are anonymous). The summary (`summarize()`) gives, per level and per office reached, the in-game day and real minutes from the start of the game (n, p25, median, p75); how often each upgrade, unlock and research was bought and at what median level and day; hires and lay-offs per role; the strike rate and median strike length; apps by size and by business model (median review and lifetime); the median cash, bank, team, XP, LOC and earnings per in-game month; and the most common rejection rules. It also has projects started and cancelled per kind and tier, sessions (minutes active, idle and hidden), the windows and tutorial steps reached, the most common client errors and the save problems. The summary also has `builds`: games and events per build (`unknown` for rows from before builds were recorded). `game=<key>` narrows both endpoints to one tester, `build=<build>` to one update. For anything else, page through `/telemetry/events` into a notebook or spreadsheet, e.g. `curl "$PROGRESSION_URL/telemetry/events?type=app_shipped&limit=5000"`. Nobody needs access to the database itself.

## 7. Data model (`docs/data-model.md` must match the real migrations)

**catalog DB:** `definitions(kind NVARCHAR(20), id NVARCHAR(40), data NVARCHAR(MAX) JSON, display_order INT, created_at, updated_at)`, PK `(kind, id)`, CHECKs on kind, id pattern, `ISJSON(data)` and a single `balance` row with id `default`. Seeded by `0004_v3_seed.sql`; later seed migrations (`0006_balance_pass.sql`, …) upsert only the definitions whose defaults changed. All are generated from `content.ts` by `frontend/scripts/export-content.ts` and `services/catalog/scripts/gen_seed.py NNNN_description`, and a test checks that the seed migrations together end at `content.ts`. `0007_level_gates.sql` is the exception: guarded `JSON_MODIFY` updates that only change a value while it still has its earlier default. `0008_desks_remote.sql` (hand-written) turns each office's `cap` into `desks` + `remote` and removes the QA Tester and AI Debugger roles; `tests/test_seed.py` checks the seed migrations together still end at the fixture.

**progression DB:** `saves(id NVARCHAR(36) PK, revision INT ≥ 1, data NVARCHAR(MAX) JSON, created_at, updated_at)`; `save_events(id BIGINT IDENTITY PK, game CHAR(12), type NVARCHAR(30), at DATETIME2, day FLOAT, level INT, data NVARCHAR(MAX) JSON)`, indexed on `(type, at)` (`0004_save_events.sql`) and `(game, id)` (`0005_save_events_game.sql`), §6 "Balancing telemetry".

Migrations 0003 in both services drop the Release 1/2 tables; old games are not carried over.

## 8. Frontend

**Runtime config:** `public/config.js` sets `window.DEVOLUTION_CONFIG = {progressionUrl, catalogUrl, engine}`. `engine: "http"` (CD and compose) stores the save in progression and reads definitions from catalog (`game/http.ts`); `engine: "local"` keeps the save in `localStorage` (`game/api.ts`). `?engine=local` in the page URL overrides it, for UI work without the services. Both implement `TycoonApi`; `game/useTycoon.ts` runs the clock and persists (local every 2 s, http every 10 s and on `pagehide`/hidden).

**Pages:** the game (`/`) and the editor (`/editor`: pick a kind, edit an item as JSON, save with the admin key kept in `sessionStorage`).

**Game screen** (desktop): the 480×270 room fills the window. The header holds the date (click or P to pause), cash with app income and wages per month shown separately (contract payouts come once, on delivery, so they are in neither), the LOC bank with LOC/s and LOC per click, and the studio level. **PROJECTS.EXE** on the left lists contracts and apps in progress (progress with exact LOC left, bugs to click, deadline in calendar and real time, Use bank, Deliver/Publish; shipping with open bugs asks first and says what it costs). One tab window on the right: Contracts, New App (five-step wizard with a live summary), Apps (portfolio with status, income, breakdown and Sequel), Team, Upgrades (R&D / Training / DevOps / Office), Market (trends, rivals, must-have features), plus News, Stats and Settings in the tray. **Stats** shows the production breakdown (`game/production.ts`: LOC/s, bugs, salary, code worth and net per role) and the track record (`game/record.ts`: lifetime income from contracts and each app model, the best apps and the appeal factors that helped them most, and each genre and topic you sold in, with how it looks this month: hot, crowded, cooling or steady). Both are derived from the save and the content, so neither changes the API. The newest headline runs above the taskbar. **The studio level opens the screen one part at a time** (`app/unlocks.ts`): New App and Apps open at `apps.small.level`, the Market at `system_levels.market`, and the R&D / DevOps / Training sub-tabs at their system level. The next window to open shows greyed out with "LV n"; later ones stay hidden. A part that is open but unused carries a NEW mark (worked out from the save). The LV badge in the header opens the level list (`components/Levels.tsx`, from `game/levels.ts` `levelRoadmap`), a level-up card says what the new level opens, and the Next step box points at each newly opened part once (`app/steps.ts`). Below 900 px everything stacks under the room with tabs. The room is drawn from the save by `game/sceneState.ts`: offices are stages, roles with art are tiers; people at a desk fill the stage's desk spots (its station slots in `layout.json`, back rows first) whatever their tier, with "+N" when the office has more desks than the room draws, and people working from home join the wall TV, upgrades with a `prop` show in the room.

**Onboarding** (`app/steps.ts`, `app/coach.ts`, `components/Coach.tsx`): one "next step" at a time, worked out from the save. On a desktop Prof. Borja reads it out in a box at the bottom of the room (portrait `fx/borja.png`, `art/sprites/borja/`), with a few lines of his own the first time each step comes up (remembered per game in `localStorage`); on a phone, or with him minimised, the step sits on top of Projects. Until the first hire the screen stays calm (`app/unlocks.ts` `openingCalm`): only Contracts and the Write key at first, Upgrades after the first delivery (the keyboard step), Team (with the Intern only) once hiring opens; the greyed level tabs and Move office wait for the first hire, and so do Borja's walk-in visits, which then start with his impossible assignment.

Number format: whole numbers below 1 000, then `1.2K, 3.5M, 8.7B, 1.1T, 4.2Qa, 9.9Qi` (truncated, never rounded up).

## 9. Visual direction and art contract

**Direction: Night Shift.** 16-bit pixel art at night: midnight-blue rooms, amber desk lamps, cyan CRT glow, rain on the windows. Chill and cozy, but quietly bleak: the company grows, the founder still sits at the same beige CRT, and the black cat is the only one who stays.

**UI chrome is HTML/CSS, not images.** Dark navy panels, ivory monospace text, amber for money and warnings, teal for supervised and positive, red for losses. All colours are CSS variables in `frontend/src/theme/palette.css`; nothing else hard-codes a colour.

**Copy tone:** short, dry, slightly hopeless. "Writes code. Mostly comments." · "Approves its own pull requests." · "Mike." No exclamation marks except "Viral!" (Release 2).

**The scene:**
- A fixed canvas of **480 × 270 native pixels**, scaled up by a whole number (`image-rendering: pixelated`). It never stretches by a fraction; extra space is letterboxed in the panel colour.
- Layers, back to front: stage background → stations (desks and machines, one per supervised tier) → characters (2–4 frame sprite sheets, animated with CSS `steps()`) → effects (`+N LoC`, steam, rain) as DOM elements.
- **Remote tiers are not drawn.** A supervised tier shows its station, with at most `slots` characters however many units are owned (the roster shows the real count).
- Every stage keeps the founder's desk with the beige CRT, the black cat and the burgundy cushion.

**Files** (ids match catalog ids, so a new tier needs only its art and one layout entry):

| What | Path | Size |
|---|---|---|
| Palette | `frontend/src/theme/palette.css` (+ the same ~32 colours in `art/palette.gpl` for drawing tools) | |
| Stage background | `frontend/src/assets/stages/<number>.png` | 480 × 270 |
| Station | `frontend/src/assets/tiers/<tier_id>/station.png` | fits its slot |
| Character sheet | `frontend/src/assets/tiers/<tier_id>/sheet.png` (frames left to right: idle, work ×2, slack) | 32 × 48 per frame |
| Portrait | `frontend/src/assets/portraits/<tier_id>.png` | 32 × 32 |
| Scene layout | `frontend/src/scene/layout.ts`: for each stage, the founder position and `{tier_id: {x, y, slots}}` | |

Art that isn't ready yet uses a labelled placeholder box of the right size, so code never waits for art. Source files (`.aseprite`, generation prompts, cleanup scripts) live in `art/`, not in `frontend/`. Log every AI-generated asset in `AI_USAGE.md`.

## 10. Later

- **Balance:** the numbers in `content.ts` come from a bot pass and a first playtest (`docs/game-design-v3.md`, end); late game (2025-2050) needs a human playtest. Known gap: the Tech Campus (144 people: 24 desks, 120 remote) is full from about 2008 until Orbital HQ opens in 2035.
- **Art:** desk spots reuse each stage's station rows, so a few tiers sit at a station drawn for another tier's size; dedicated generic desks would look better.
- **The Big Exit** (prestige) is not designed for v3 yet.
