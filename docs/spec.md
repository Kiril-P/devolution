# DEVOLUTION: Technical Spec (the contract between workstreams)

> Change this file through a PR that the owners of every affected workstream review. Code that disagrees with this spec is a bug in one or the other: fix whichever is wrong, in the same PR.
>
> **Spec revision 2 (2026-11-23).** This replaces revision 1 (LoC + technical debt, 3 eras, 12 upgrades). The game is now the **core loop** from `game_design_document.md`: lines of code and cash, 11 staff tiers with wages, 5 stages and the supervision mechanic. This is **Release 1**; contracts and app launches (Release 2) and The Big Exit (Release 3) come later (§10). Why: `docs/decisions.md` ADR-3 and ADR-6.

## 0. The game in one paragraph

You are a tired developer in a basement at night. You click to write code (LoC). Every line you or your staff write is billed to clients, so code turns into cash. Cash hires staff and pays their wages every second. A new hire first works **remote at 50%**. Buying the next building (**stage**) gives them a desk, so they're **supervised at 100%**. Hire faster than you can house people and the wages outrun the billing; when cash hits $0, the paid staff go **quiet quitting** and work at 20% until you fix payroll. LoC buys upgrades. The stages go Basement → Garage → Coworking Space → Tech Campus → Orbital HQ, and the last hire is Mike. The tone is quiet, dark and a little bleak: the company grows, the founder doesn't.

## 1. Architecture

```
 Browser (static UI on Azure Static Web Apps: <prefix>-ui)
   │  fetch() with CORS, origin = the SWA URL only
   ├──────────────► progression  (Container App <prefix>-progression, FastAPI)
   │                    │  owns DB <prefix>-progression-db: games and what they own
   │                    │  HTTP (timeout 2 s) GET /tiers|/upgrades|/stages/{id}, only when buying
   │                    ▼
   └──────────────► catalog      (Container App <prefix>-catalog, FastAPI)
                        owns DB <prefix>-catalog-db: definitions (tiers, stages, upgrades)
```

- Exactly **two** services, one container each, one database each. Neither service connects to the other's database.
- **catalog** owns *definitions*: what can exist and its numbers. Designers edit them in the editor page. **progression** owns *games*: what one player has, and every economy calculation.
- The browser calls **both** services. It reads definitions from catalog and the game from progression. Progression calls catalog **only when buying** (hire, upgrade, expansion), so a catalog outage never stops coding, billing, wages or idle production.
- Each service is layered: `api/` (FastAPI routes + request/response models) → `domain/` (pure functions, no I/O: **this is the "core logic" the 70% coverage applies to**) → `repo/` (SQL), plus `clients/` (outgoing HTTP, progression only).

## 2. Stack (pin exact versions in `requirements*.txt` / `package-lock.json`)

| Part | Choice |
|---|---|
| Services | Python 3.12, FastAPI, uvicorn, pymssql, httpx (progression), pydantic v2 |
| Tests | pytest, pytest-cov, `fastapi.testclient`; repos replaced with in-memory fakes in unit tests |
| Lint/format | ruff (`ruff check`, `ruff format --check`) |
| Dependencies | `requirements.txt` = runtime only (goes in the image); `requirements-dev.txt` = `-r requirements.txt` + test/lint tools (CI installs this) |
| Security scan | pip-audit, npm audit, and Bandit SAST (recommended by the assignment) |
| Frontend | Vite + React + TypeScript, built to static files; eslint + prettier; vitest |
| Local DB | `mcr.microsoft.com/mssql/server:2022-CU28-ubuntu-22.04` in compose (pinned to a cumulative update) |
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

In Azure, `DB_PASSWORD` and `CATALOG_ADMIN_KEY` are Container App secrets (`secretref:`), set from GitHub secrets. Nothing secret goes in the repo or the image. Commit `.env.example` and keep `.env` in `.gitignore`.

**Health:** `GET /health` → `200 {"status":"ok","db":"ok"}` when `SELECT 1` succeeds within 3 s. Otherwise `503 {"status":"degraded","db":"unavailable"}`. Never report healthy when the DB can't be reached.

**Request log:** exactly one JSON line per request on stdout, at INFO, from middleware. **No request bodies, no headers.**
```json
{"svc":"progression","method":"GET","path":"/games/4f1c…","route":"/games/{game_id}","status":200,"duration_ms":12.4}
```
`route` is the path template, which is what the SLO query groups by.

**Errors:** every non-2xx response has the body `{"error":"<snake_code>","message":"<human sentence>"}`. A catch-all handler turns unexpected exceptions into `500 {"error":"internal","message":"Something broke on our side."}` and logs the traceback to stderr (not to the client). It runs inside the CORS middleware, so the browser can read the error. Validation errors are `422 validation_error`. Database connection failures and timeouts (including Azure SQL resume errors 40613, 20002, 20003) return `503 {"error":"db_unavailable","message":"The database is waking up. Try again in a minute."}`; the browser treats it like any other 503 (retry with backoff).

**Migrations:** `services/<svc>/migrations/NNNN_description.sql`, applied in order at startup by `app/migrate.py`. It records applied versions in `schema_migrations(version INT PRIMARY KEY, applied_at DATETIME2)`, applies each file in a transaction, and retries the DB connection with backoff for up to about 90 s (Azure SQL serverless resume, errors 40613 / 20002 / 20003). **Never edit a migration that has been merged. Add a new one.**

**Container:** `python:3.12-slim`, pinned to an exact tag and digest, `COPY requirements.txt` then `COPY app/ migrations/` (no `COPY . .`), runs as non-root user `app`, listens on **8000**.

## 4. Game rules (progression `app/domain/economy.py`, pure functions)

### 4.1 Words

| Word | Meaning |
|---|---|
| **LoC** | Lines of code. Written by clicks and staff. Spent on upgrades. |
| **Cash** ($) | Earned by billing every LoC written. Spent on hires and stages; paid out as wages. |
| **Tier** | A kind of staff (Unpaid Intern … Mike). You hire *units* of a tier. |
| **Stage** | The building, 1–5. You buy the next one; you never lose one. |
| **Supervised / Remote** | A tier is supervised when `game.stage ≥ tier.home_stage`, otherwise remote. |
| **Quiet quitting** | Cash is $0 and payroll can't be met: paid staff work at 20%. |

### 4.2 Constants (in `economy.py`, not in the DB)

| Name | Value | Meaning |
|---|---|---|
| `BASE_LOC_PER_CLICK` | 1 | before upgrades |
| `BASE_BILLING_RATE` | 0.5 | $ per LoC written, before upgrades |
| `BASE_REMOTE_EFFICIENCY` | 0.5 | output of a remote tier |
| `QUIET_QUITTING_FACTOR` | 0.2 | output of tiers with `wage > 0` while quiet quitting |
| `OFFLINE_CAP_SECONDS` | 8 · 3600 | longest stretch one settle covers |
| `MAX_CLICKS_PER_REQUEST` | 60 | sanity cap, not anti-cheat |

### 4.3 Derived values

All values come from the game's own rows (`owned_tiers`, `owned_upgrades` snapshots, `games.stage`), never from catalog at settle time. Upgrade effects are listed in §4.6.

```
loc_per_click   = (BASE_LOC_PER_CLICK + Σ click_add) · Π click_mult
billing_rate    = BASE_BILLING_RATE · Π billing_mult                      # $ per LoC
remote_eff      = min(1.0, BASE_REMOTE_EFFICIENCY + Σ remote_add)
global_mult     = Π over owned tiers: tier.global_mult ^ quantity        # Mike
for each owned tier t (quantity q > 0):
    eff_t        = 1.0 if stage ≥ t.home_stage else remote_eff
    tier_mult_t  = Π tier_mult upgrades whose target is t or null (all tiers)
    out_t        = q · t.lps · eff_t · tier_mult_t · global_mult         # LoC/s
    wage_t       = q · t.wage
wages           = Π wage_mult · Σ wage_t                                 # $/s
lps_full        = Σ out_t
lps_quiet       = Σ out_t · (QUIET_QUITTING_FACTOR if t.wage > 0 else 1)
net_full        = lps_full · billing_rate − wages                        # $/s
```

Both copies (Python and TypeScript) compute these the same way so they agree to the last bit: every Σ is a plain left-to-right sum, tiers and upgrades are taken in ascending id order, and every `^` is repeated multiplication. Near a payroll bounce the last bit of `net_full` decides whether staff quiet-quit.

`lps_full`, `lps_quiet` and `net_full` only change when the player buys or lays off something, so they are constant between actions. That keeps idle progress exact (§4.4).

### 4.4 Settling (start of every request that reads or changes a game, inside its transaction)

```
e = clamp(now − last_settled_at, 0, OFFLINE_CAP_SECONDS)
if net_full ≥ 0 or cash + net_full · e ≥ 0:          # payroll holds the whole time
    Δloc = lps_full · e;  cash += net_full · e
else:                                                  # cash runs out, then quiet quitting
    t0   = cash / (−net_full)                          # 0 if cash is already 0
    Δloc = lps_full · t0 + lps_quiet · (e − t0);  cash = 0
loc += Δloc;  total_loc_earned += Δloc;  last_settled_at = max(now, last_settled_at)
```

`now` is the progression server's UTC clock (`datetime.now(timezone.utc)`, cut to whole milliseconds so it survives the round trip through the database unchanged), read once per request inside the transaction (the domain refuses times without a UTC offset and converts any other offset to UTC before comparing, so elapsed time is real time even across a DST change); `last_settled_at` is stored as UTC `DATETIME2`. The browser never sends a time. `last_settled_at` never moves backwards: if a server's clock is behind (an NTP step, two replicas), that request settles nothing, and the time is not counted twice later.

- **Quiet quitting** is a derived state, not a stored flag: `quiet_quitting = (cash == 0 and net_full < 0)`.
- While quiet quitting, billing income is smaller than the wages it pays, so cash stays at 0 and no debt builds up. (Proof: `lps_quiet ≤ lps_full`, so `lps_quiet · billing_rate − wages ≤ net_full < 0`.)
- The way out is to make `net_full ≥ 0`: lay staff off (§4.5), buy a billing, wage or remote-efficiency upgrade with LoC (LoC still trickles in at 20%), or build the next stage so remote staff become supervised. Clicking still writes LoC and bills cash, but that cash drains again at `net_full`.
- **Away summary:** the settle at the start of `GET /games/{id}` also reports what it covered (§6 `away`). It comes from the same numbers the settle stores, so the browser never estimates offline progress. `payroll_ran_out_after` is `t0` when cash was above 0 before and ran out during the stretch (`e` when it hits exactly 0 at the end), otherwise `null`.
- `total_cash_earned` grows by billing income only: `Δloc · billing_rate` plus click billing. It is for stats and The Big Exit (§10).

### 4.5 Actions

| Action | Cost | Valid when (else error) | Effect |
|---|---|---|---|
| **Write code** `clicks = n` | — | `clicks` must be a JSON integer (else `422 validation_error`); values outside `0..60` are clamped, not rejected | `Δloc = n · loc_per_click`; `loc`, `total_loc_earned` += Δloc; `cash`, `total_cash_earned` += `Δloc · billing_rate` |
| **Hire** one unit of tier | `ceil(round(tier.base_cost · tier.cost_growth ^ owned, 6))` $ (the `round` drops float noise such as `110.00000000000001`; `cost_growth ^ owned` is computed by repeated multiplication, so the Python and TypeScript copies agree to the last bit; a price too big for a float is infinite, so the hire is `insufficient_cash`) | the request's `owned` equals the stored quantity (`stale_quantity`, so a retry or double click can't buy twice); tier exists (`tier_not_found`); `stage ≥ tier.unlock_stage` (`stage_locked`); `max_quantity` null or `owned < max_quantity` (`max_quantity_reached`); `cash ≥ price` (`insufficient_cash`) | `cash −= price`; `owned += 1`; snapshot refreshed (§4.7) |
| **Lay off** one unit | — | the request's `owned` equals the stored quantity (`stale_quantity`); `owned ≥ 1` (`not_owned`) | `owned −= 1`. No refund. Snapshot kept. Needs no catalog call. |
| **Buy upgrade** (one-time) | `upgrade.cost_loc` LoC | upgrade exists (`upgrade_not_found`); not owned (`already_owned`); `stage ≥ upgrade.required_stage` (`stage_locked`); `loc ≥ cost` (`insufficient_loc`) | `loc −= cost`; row added with a snapshot of its effect |
| **Expand** to the next stage | `stage.cost` $ | request says `stage = current + 1` (`stale_stage`, so a double click can't buy twice); that stage exists (`stage_not_found`; there is no stage 6); `cash ≥ cost` (`insufficient_cash`) | `cash −= cost`; `stage += 1`. Tiers with `home_stage ≤ stage` become supervised. |

Settle first, then validate, then apply, all in one transaction. Prices never depend on anything the browser sends.

For **Expand**, the body's `stage` must be `current + 1`; anything else is `409 stale_stage` **before** catalog is called (from a plain, unlocked read of the game), so stage 7 from stage 2 is `stale_stage`, not `stage_not_found`. `stale_stage` is checked again inside the transaction.

For **Hire**, a body `owned` that differs from the stored quantity is `409 stale_quantity` before catalog is called (same plain read), so a double click is `stale_quantity` even when catalog is down or the tier is unknown. It is checked again inside the transaction.

### 4.6 Upgrade effects

Each upgrade has exactly one `effect` with one `value` (and `target_tier` for `tier_mult`).

| `effect` | `value` | Meaning |
|---|---|---|
| `click_add` | > 0 | + value LoC per click |
| `click_mult` | ≥ 1 | × value LoC per click |
| `tier_mult` | ≥ 1 | × value output of `target_tier` (null target = every tier) |
| `billing_mult` | ≥ 1 | × value $ per LoC |
| `wage_mult` | 0.1–1 | × value total wages |
| `remote_add` | 0–0.5 | + value remote efficiency (capped at 100%) |

### 4.7 Snapshot policy

`owned_tiers` stores the tier's `name, lps, wage, home_stage, global_mult` copied from catalog at the **latest hire** of that tier; the next hire refreshes the snapshot for all units. `owned_upgrades` stores the upgrade's `name, effect, target_tier, value` at purchase. Catalog edits therefore affect a game only when that game buys again. Deleting a tier or upgrade in catalog removes it from the shop; games that own it keep it working. The stage a game is on is just a number; stage costs are read from catalog only when expanding.

### 4.8 Starting state and default balance

A new game: `loc = 0`, `cash = 0`, `stage = 1`, nothing owned. The founder is not a tier: the founder is the click.

Default **stages** (seeded in catalog `0002_seed.sql`, numbers are a starting balance to tune):

| # | Name | Cost | Houses (home_stage) |
|---|---|---|---|
| 1 | The Basement | start | — |
| 2 | The Garage | $500 | Unpaid Intern |
| 3 | Coworking Space | $6,000 | Junior Developer |
| 4 | Tech Campus | $250,000 | Outsourced Dev Farm, Senior 10x Engineer, Agile Scrum Team, AI Coding Copilot |
| 5 | Orbital HQ | $50,000,000 | Agent Swarm, Quantum Server Farm, Alien Freelancer, Singularity Core, Mike |

Default **tiers** (rule of thumb: `wage ≈ 0.7 · lps · BASE_BILLING_RATE`, so a remote hire costs more than it bills and a supervised one earns more than it costs; AI tiers are the exception):

| order | id | Name | unlock → home | base cost $ | LoC/s | wage $/s | notes |
|---|---|---|---|---|---|---|---|
| 1 | `intern` | Unpaid Intern | 1 → 2 | 15 | 1 | 0 | immune to quiet quitting |
| 2 | `junior-dev` | Junior Developer | 2 → 3 | 120 | 10 | 3.5 | |
| 3 | `dev-farm` | Outsourced Dev Farm | 3 → 4 | 1,300 | 60 | 21 | |
| 4 | `senior-10x` | Senior 10x Engineer | 3 → 4 | 14,000 | 260 | 91 | |
| 5 | `scrum-team` | Agile Scrum Team | 3 → 4 | 150,000 | 1,400 | 490 | |
| 6 | `ai-copilot` | AI Coding Copilot | 4 → 4 | 1,600,000 | 7,800 | 0 | needs no desk and no salary |
| 7 | `agent-swarm` | Autonomous Agent Swarm | 4 → 5 | 20,000,000 | 44,000 | 15,400 | |
| 8 | `quantum-farm` | Quantum Server Farm | 4 → 5 | 330,000,000 | 260,000 | 91,000 | |
| 9 | `alien` | Alien Freelancer | 5 → 5 | 5.1e9 | 1.6e6 | 560,000 | |
| 10 | `singularity` | Singularity Core | 5 → 5 | 7.5e10 | 1.0e7 | 3.5e6 | |
| 11 | `mike` | Mike | 5 → 5 | 1.0e12 | 6.5e7 | 1 | `max_quantity 1`, `global_mult 2` |

All tiers use `cost_growth 1.15`. Default **upgrades** (about 16, at least one of each effect; full list in the seed migration):

| id | Name | Category | Stage | LoC | Effect |
|---|---|---|---|---|---|
| `mech-keyboard` | Mechanical Keyboard | hardware | 1 | 50 | click_add 1 |
| `invoice-template` | Invoice Template | management | 1 | 200 | billing_mult 1.5 |
| `second-monitor` | Second Monitor | hardware | 2 | 2,000 | click_mult 2 |
| `slack-huddles` | Slack Huddles | management | 2 | 3,000 | remote_add 0.15 |
| `stack-overflow` | Stack Overflow Tab | tech | 2 | 5,000 | tier_mult junior-dev 2 |
| `payroll-software` | Payroll Software | management | 3 | 40,000 | wage_mult 0.9 |
| `ci-pipeline` | CI Pipeline | tech | 3 | 100,000 | tier_mult all 1.5 |
| `hourly-rates` | Hourly Rates | management | 4 | 1,000,000 | billing_mult 2 |
| … | | | | | |

## 5. API: catalog

All three resources share the same rules: `GET` is public; `POST`, `PUT`, `DELETE` need the header `X-Admin-Key: <CATALOG_ADMIN_KEY>` (`401 admin_key_required` when missing or wrong). IDs match `^[a-z0-9-]{2,40}$`.

| Method | Path | Body | Responses |
|---|---|---|---|
| GET | `/health` | | 200 / 503 |
| GET | `/catalog` | | 200 `{"stages":[Stage],"tiers":[Tier],"upgrades":[Upgrade]}`: everything the UI needs in one call |
| GET | `/stages` · `/stages/{number}` | | 200 · 404 `stage_not_found` |
| PUT | `/stages/{number}` | `StageIn` | 200 · 404 · 422 · 401. Stages 1–5 are fixed: no POST/DELETE. |
| GET | `/tiers` · `/tiers/{id}` | | 200 ordered by `display_order` · 404 `tier_not_found` |
| POST | `/tiers` | `Tier` | 201 · 409 `tier_exists` · 422 · 401 |
| PUT | `/tiers/{id}` | `Tier` without `id` | 200 · 404 · 422 · 401 |
| DELETE | `/tiers/{id}` | | 204 · 404 · 401 |
| GET | `/upgrades` · `/upgrades/{id}` | | 200 ordered by `required_stage, display_order` · 404 `upgrade_not_found` |
| POST | `/upgrades` | `Upgrade` | 201 · 409 `upgrade_exists` · 422 · 401 |
| PUT | `/upgrades/{id}` | `Upgrade` without `id` | 200 · 404 · 422 · 401 |
| DELETE | `/upgrades/{id}` | | 204 · 404 · 401 |

```json
Stage:   {"number":2,"name":"The Garage","description":"Knock through the wall. Smells like oil and ambition.","cost":500}

Tier:    {"id":"junior-dev","name":"Junior Developer","description":"Copies from forums. Breaks prod on Fridays.",
          "display_order":2,"unlock_stage":2,"home_stage":3,"base_cost":120,"cost_growth":1.15,
          "lps":10,"wage":3.5,"global_mult":1.0,"max_quantity":null}

Upgrade: {"id":"slack-huddles","name":"Slack Huddles","description":"Remote staff now feel watched.",
          "category":"management","required_stage":2,"cost_loc":3000,
          "effect":"remote_add","target_tier":null,"value":0.15,"display_order":40}
```

Validation (422 otherwise):
- **Stage:** `cost ≥ 0` (stage 1 must be 0); `name` 1–80 chars; `description` ≤ 300.
- **Tier:** `1 ≤ unlock_stage ≤ home_stage ≤ 5`; `base_cost > 0`; `1.0 ≤ cost_growth ≤ 3.0`; `lps ≥ 0`; `wage ≥ 0`; `global_mult ≥ 1.0`; `max_quantity` null or ≥ 1.
- **Upgrade:** `category` ∈ {hardware, management, tech}; `1 ≤ required_stage ≤ 5`; `cost_loc > 0`; `effect` and `value` follow §4.6; `target_tier` only allowed with `tier_mult` (it isn't checked against `tiers`, by design: definitions can be created in any order).

DELETE is a hard delete (progression's snapshots keep owned copies working).

## 6. API: progression

| Method | Path | Body | Responses |
|---|---|---|---|
| GET | `/health` | | 200 / 503 |
| POST | `/games` | | 201 `GameState` |
| GET | `/games/{id}` | | 200 `GameState` (settled) with `away` · 404 `game_not_found` |
| POST | `/games/{id}/code` | `{"clicks": int}` | 200 `GameState` |
| POST | `/games/{id}/hires` | `{"tier_id": str, "owned": int}` | 200 · 404 `tier_not_found` · 409 `stale_quantity` / `stage_locked` / `max_quantity_reached` / `insufficient_cash` · 503 `catalog_unavailable` |
| POST | `/games/{id}/layoffs` | `{"tier_id": str, "owned": int}` | 200 · 409 `stale_quantity` / `not_owned` |
| POST | `/games/{id}/upgrades` | `{"upgrade_id": str}` | 200 · 404 `upgrade_not_found` · 409 `already_owned` / `stage_locked` / `insufficient_loc` · 503 `catalog_unavailable` |
| POST | `/games/{id}/expansions` | `{"stage": int}` | 200 · 404 `stage_not_found` · 409 `stale_stage` / `insufficient_cash` · 503 `catalog_unavailable` |

**Contracts (spec §10).** `POST /games` takes an optional body `{"rules": "classic" | "contracts"}` (default `classic`, so the Release 1 browser is unchanged). A contracts game has a `studios` row; every endpoint above works on it too, settles with `app/domain/studio.py` instead of §4.4, and returns `GameState` plus `studio` (the `StudioView` of `frontend/src/game/studio.ts`) and no `away`. `POST /code` writes into the focused job. The contracts endpoints settle first, mark the player as present (`last_seen`), then act, under the same `UPDLOCK` as the others; a classic game gets `409 wrong_rules` and is unchanged.

| Method | Path | Body | Responses |
|---|---|---|---|
| POST | `/games/{id}/contracts` | `{"offer_id": str, "pitch": number = 1}` | 200 · 404 `offer_gone` · 409 `slot_busy` / `not_enough_stars` / `client_walked` |
| POST | `/games/{id}/walkaways` | `{"offer_id": str}` | 200 · 404 `offer_gone` |
| POST | `/games/{id}/drops` | `{"job_id": str}` or none (the focused job) | 200 · 404 `no_job` |
| POST | `/games/{id}/focus` | `{"job_id": str}` | 200 · 404 `no_job` |
| POST | `/games/{id}/reviews` | `{"job_id": str, "spotted": 0..3, "missed": 0..3}` | 200 · 404 `no_job` · 409 `already_reviewed` |
| POST | `/games/{id}/events/{event_id}/claims` | `{"part": int}` (outage: the bug squashed) or none | 200 · 404 `event_gone` · 409 `missed` |
| PUT | `/games/{id}/autopilot` | `{"on": bool}` | 200 · 409 `autopilot_locked` |

Offer and job ids match `^j[0-9]{1,9}$`; `pitch` is `0..10` and clamped by the rules to `1..1.8`. The minigame results (`pitch`, `spotted`, `missed`) come from the browser and are trusted within those ranges: a player who edits requests can game a pitch or a review, which costs nobody else anything.

Every endpoint under `/games/{id}` returns `404 game_not_found` for an unknown id (a malformed body is checked first, so it is `422` even for an unknown id). Request bodies validate `tier_id` / `upgrade_id` against `^[a-z0-9-]{2,40}$` and `stage` as `1..255` (`422 validation_error`) before any catalog call, and the id is URL-encoded into the catalog path. `owned` in hires and lay-offs is the quantity the browser saw; the browser never retries a 409, it refreshes from the response. `POST /code` is not idempotent: on a network error the browser drops that batch rather than resending it.

`GameState`:
```json
{"id":"uuid","stage":2,
 "loc":9070.0,"cash":1280.0,"total_loc_earned":9120.0,"total_cash_earned":4560.0,
 "loc_per_click":2.0,"loc_per_second":11.0,"cash_per_second":-1.5,
 "billing_rate":0.5,"wages_per_second":7.0,"remote_efficiency":0.5,
 "quiet_quitting":false,"payroll_runs_out_in":853.3,
 "staff":[{"tier_id":"intern","name":"Unpaid Intern","quantity":1,"supervised":true,"loc_per_second":1.0,"wages_per_second":0.0},
          {"tier_id":"junior-dev","name":"Junior Developer","quantity":2,"supervised":false,"loc_per_second":10.0,"wages_per_second":7.0}],
 "upgrades":["mech-keyboard"],
 "server_time":"2026-11-23T22:00:00.000Z"}
```
- `loc_per_second` and `cash_per_second` are the rates **right now**: `lps_quiet` and `0` while quiet quitting, otherwise `lps_full` and `net_full`.
- `payroll_runs_out_in` is seconds until cash hits 0 at the current rates (`cash / −net_full`), or `null` when `net_full ≥ 0` or already quiet quitting.
- `staff[].loc_per_second` already includes efficiency, upgrades, Mike and quiet quitting.
- `staff[]` lists owned tiers with `quantity > 0` only, sorted by `tier_id`; the browser re-sorts by catalog `display_order`. `staff[].wages_per_second = quantity · wage · Π wage_mult`, so the rows add up to `wages_per_second`.
- Numbers are unrounded floats; the browser formats them (§8). The example shows 853.3 for brevity.
- `server_time` is the new `last_settled_at` in UTC with milliseconds (`YYYY-MM-DDTHH:MM:SS.mmmZ`, the same format as JavaScript's `toISOString()`), for information and ordering: it never decreases for a game, and its fixed-width UTC format compares correctly as a string (the browser uses that to ignore out-of-order responses; see §8 Behaviour).
- How the example adds up: LoC is only spent on upgrades (`mech-keyboard`, 50), so `loc = 9120 − 50`. Every LoC was billed at 0.5, so `total_cash_earned = 4560`; cash = 4560 − 500 (Garage) − 15 − 120 − 138 (hires) − 2507 (wages paid) = 1280.

`GET /games/{id}` adds one field to `GameState`, `away`: what this request's settle covered (§4.4). No other endpoint returns it, because only loading the game follows time away.
```json
"away":{"elapsed_seconds":93600.0,"seconds":28800.0,"capped":true,
        "loc":93226.7,"cash_billed":46613.3,"wages_paid":47893.3,"cash_change":-1280.0,
        "quiet_quitting_started":true,"payroll_ran_out_after":853.3}
```
(The example is the `GameState` example above left alone for 26 h: cash runs out after 853.3 s, then 3 LoC/s for the rest of the 8 h.)
- `elapsed_seconds` is real time since the last settle (`now − last_settled_at`, at least 0). `seconds` is the part that was credited, `min(elapsed_seconds, OFFLINE_CAP_SECONDS)`; `capped` is `elapsed_seconds > OFFLINE_CAP_SECONDS`.
- `loc` is the settle's `Δloc`. `cash_billed` is `Δloc · billing_rate`. `cash_change` is cash after minus cash before. `wages_paid` is `max(0, cash_billed − cash_change)`, so the three always add up on screen.
- `quiet_quitting_started` is true when the game was not quiet quitting before the settle and is after it. A game that was already quiet quitting has `false` and `quiet_quitting: true`.
- The summary is not stored. If the response is lost, the progress is kept but that summary is gone; the next load reports only the time since this settle.

**Buying (hire, upgrade, expansion) is concurrency-safe:**
1. Call catalog (`GET /tiers/{id}`, `/upgrades/{id}` or `/stages/{n}`) with a 2 s timeout for the whole call, **outside** the DB transaction. 404 with catalog's matching body (`{"error":"tier_not_found"}` etc.) → that `*_not_found`; any other 404 (a stopped Container App, a wrong `CATALOG_URL`) counts as unavailable. Any other response than 200/404 (timeout, connection error, 5xx, another 4xx, or a body that fails the `Tier`/`Upgrade`/`Stage` model, breaks the §5 validation rules, contains NaN/Infinity, or names a different id or stage than was asked for) → `503 catalog_unavailable`. At most 8 catalog calls wait at once; while catalog hangs, further purchases get `503` immediately instead of queueing.
2. `BEGIN TRAN`; `SELECT … FROM games WITH (UPDLOCK, ROWLOCK) WHERE id=@id`; settle; validate; apply; `COMMIT`.
3. Two purchases at once on the same game run one after the other because of `UPDLOCK`, so cash or LoC can't be spent twice. Write a test for this.

Write code and lay off need no catalog call. `GET /games/{id}` also writes (it settles), so it uses the same lock.

## 7. Data model (target; `docs/data-model.md` must match the real migrations)

**catalog DB**
- `stages(number TINYINT PK, name NVARCHAR(80), description NVARCHAR(300), cost FLOAT, updated_at)`
- `tiers(id NVARCHAR(40) PK, name NVARCHAR(80), description NVARCHAR(300), display_order INT, unlock_stage TINYINT, home_stage TINYINT, base_cost FLOAT, cost_growth FLOAT, lps FLOAT, wage FLOAT, global_mult FLOAT, max_quantity INT NULL, created_at, updated_at)`
- `upgrades(id NVARCHAR(40) PK, name NVARCHAR(80), description NVARCHAR(300), category NVARCHAR(20), required_stage TINYINT, cost_loc FLOAT, effect NVARCHAR(20), target_tier NVARCHAR(40) NULL, value FLOAT, display_order INT, created_at, updated_at)`
- Seeded by `0002_seed.sql` with the defaults in §4.8. Use `CHECK` constraints for the ranges in §5 where SQL Server allows it.

**progression DB**
- `games(id UNIQUEIDENTIFIER PK, stage TINYINT, loc FLOAT, cash FLOAT, total_loc_earned FLOAT, total_cash_earned FLOAT, last_settled_at DATETIME2, created_at DATETIME2)`
- `owned_tiers(game_id FK→games, tier_id NVARCHAR(40), name NVARCHAR(80), quantity INT, lps FLOAT, wage FLOAT, home_stage TINYINT, global_mult FLOAT, updated_at; PK(game_id, tier_id))`. A row with `quantity 0` (everyone laid off) may stay.
- `owned_upgrades(game_id FK→games, upgrade_id NVARCHAR(40), name NVARCHAR(80), effect NVARCHAR(20), target_tier NVARCHAR(40) NULL, value FLOAT, purchased_at; PK(game_id, upgrade_id))`
- `studios(game_id PK FK→games, state NVARCHAR(MAX) CHECK (ISJSON(state)=1), updated_at)` (migration 0002, §10): only contracts games have a row, so every game from before it stays classic.

`tier_id`, `upgrade_id` and `stage` refer to catalog **by value only**: there are no foreign keys across databases. Money and LoC are `FLOAT` (64-bit): whole numbers are exact up to about 9×10^15, beyond that the game only needs about 3 significant digits on screen.

## 8. Frontend

**Runtime config:** `public/config.js` sets `window.DEVOLUTION_CONFIG = {progressionUrl, catalogUrl, engine, rules}`. `rules` is `"contracts"` (default; CD writes it) or `"classic"`, and with the http engine it only picks the rules of a new game (`POST /games`): a game the browser already has keeps its own (§6, §10). CD overwrites it with the Azure URLs; the local one points at `localhost`. `engine` is `"http"` (the services, `frontend/src/game/http.ts`) or `"local"` (the rules run in the browser, `api.ts`); both implement the same `GameApi`. It defaults to `"local"` until progression has its game endpoints (#9, #10); then the default flips to `"http"` and CD writes it.

**Pages:** the game (`/`) and the editor (`/editor`, catalog CRUD for tiers, upgrades and stage costs; asks for the admin key and keeps it in `sessionStorage`).

**Game screen layout** (desktop; below 900 px wide the panels stack: header, scene, permit card, panel tabs, stage path):

```
┌ DEVOLUTION ───── LoC 9.0K ─── $1,280 ─── +11 LoC/s · −$1.50/s ─────────────┐
│                                         │ [Roster] [Upgrades] [Stats] [⚙]  │
│        SCENE (stage art, §9)            │ Role         Owned  LoC/s  Wage  │
│   click the founder's desk = write code │ Unpaid Intern  1     1    $0/s   │
│   "+2 LoC" floats up                    │  Supervised 100%       [Hire $18]│
│                                         │ Junior Dev     2    10    $7/s   │
├─────────────────────────────────────────┤  Remote 50%            [Hire $159]│
│ CONSTRUCTION PERMIT  Lease the cowork…  │ Outsourced…  🔒 Coworking Space  │
│ Gives Junior Developers a desk  [$6,000]│ …                                │
├─────────────────────────────────────────┴──────────────────────────────────┤
│  Basement › [Garage] › Coworking Space › Tech Campus › Orbital HQ          │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Header:** LoC, cash, LoC/s and net $/s. Net $/s is red when negative, with "Payroll bounces in 14:13" from `payroll_runs_out_in`.
- **Write code:** clicking the founder's desk in the scene (and a visible **WRITE CODE** button for keyboard and touch; Space also works). Each click shows `+N LoC` locally at once.
- **Roster tab:** all tiers in `display_order`. Locked tiers show the stage that unlocks them. Owned tiers show a **Remote 50%** (amber) or **Supervised 100%** (teal) badge, their LoC/s and wage, a Hire button with the next price, and a small Lay off action.
- **Upgrades tab:** affordable and upcoming upgrades by category, priced in LoC; owned ones collapse into a list.
- **Permit card:** the next stage, its cost, and which tiers it gives a desk. At stage 5 it shows "Nothing left to build." (The Big Exit takes this spot in Release 3.)
- **Quiet quitting:** a banner ("Payroll bounced. Your team is quietly quitting."), the scene dims, paid staff switch to their slacking frame, and the roster badges show 20%.

**Behaviour:**
- Counters animate locally from the last `GameState` (`loc_per_second`, `cash_per_second`, and the switch to quiet quitting at `payroll_runs_out_in`), counting from the moment the response **arrived** (`performance.now()`), never from `server_time` against the browser's own clock. Every server response resets them to the server's values.
- Clicks are grouped and sent every 2 s, before any purchase, and on `visibilitychange`/`pagehide`.
- At most one request per game is in flight. A purchase first flushes pending clicks and **awaits** that response, then sends the purchase.
- The server applies a click batch at request time, after settling (§4.5). The browser adds click LoC and cash to its counters at once and accepts that, near a payroll bounce, the server's values (which win) can be lower by up to one batch interval of production.
- Displayed prices use the same formula as the server, but the server decides (it returns 409 when the browser's numbers are stale).
- The game id lives in `localStorage`. The last good `GET /catalog` response is kept in `localStorage` as a **display cache only**, so the roster still renders when catalog is down; Hire, Upgrade and Expand are then disabled with "Catalog offline".
- Cold start: a `fetch` that fails, or a `502/503/504`, shows "Servers are waking up (≈30–60 s)…" and retries with backoff (2, 4, 8, 15, then every 30 s). After about 90 s of failures it says the servers look offline, keeps retrying, and offers "Try again now". Never a blank screen or a stack trace. During play the same failure shows a "Reconnecting…" strip instead. A click batch is resent only after a `503` (the server never applied it); after a network error or timeout it is dropped (§6). `503 catalog_unavailable` from a purchase switches the game to "Catalog offline", not to the cold-start screen.
- **While you were away:** when the first successful `GET /games/{id}` after the page opens has `away.seconds ≥ 60` and credited some progress (`away.loc > 0`, or cash or wages moved), a modal pop-up shows the credited time (`away.seconds`, at most 8 h), LoC written, cash billed, wages paid, and "Payroll bounced while you were away" if `quiet_quitting_started`. When `capped`, it also says how long the player was really gone and that the team stops after 8 hours. It uses the server's `away` numbers only, never the browser's clock. Later loads (retries, reconnects) don't show it again. Breaks under a minute (a reload, a quick tab switch) get no pop-up: with staff, every reload credits a little progress, and a pop-up on each would nag.
- Number format: whole numbers below 1 000, then `1.2K, 3.5M, 8.7B, 1.1T, 4.2Qa, 9.9Qi` (truncated, never rounded up).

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

## 10. Later releases (not in Release 1: don't build before Release 1 is deployed and documented)

New tables and endpoints come as **new migrations** and **additions** to this spec; Release 1 contracts don't change.

- **Release 2: contracts and apps.** *Client contracts:* spend LoC on a job, get a fixed cash payout after a fixed time; the safe way out of quiet quitting. *Own apps:* spend LoC to launch; a seeded roll decides flop / success / viral; viral income decays over time. Tier specials arrive here: Senior 10x boosts Juniors, Scrum Team adds contract slots, AI Copilot charges an API fee per launch, Agent Swarm auto-completes small contracts, Quantum improves launch odds, Alien Freelancer wants Compute Credits, Singularity Core launches viral apps. Decaying income makes rates change over time, so Release 2 needs its own exact-settle design before coding.
  - **Prototype in the browser (2026-11-26, local engine only; the services are unchanged).** `frontend/src/game/studio.ts` plays contracts with `rules: "contracts"` in `config.js` (the local default). Clicks and staff write LoC; cash comes only from delivered jobs; wages still drain. The board always holds a quick, a normal and a big offer (seeded; sized to the team's current pace, quick ones to the team alone), refreshed as they expire; one job slot. Shipping in the first half of the deadline adds a 10% tip; late pays half and costs 2 reputation; dropping costs 1. Stars at 6/20/50/120/300 reputation unlock better clients. After 5 deliveries the autopilot can pick jobs the team finishes in time, at list price, which keeps idle and offline play paying. Events every 150–330 s, visible for 12 s: Pizza Friday (3× code for 60 s) and Rush job (a 3× offer for 30 s). The Pitch minigame raises the payout up to a hidden per-offer limit, or the client walks. Settling walks from one event to the next (job done, deadline, payroll out, offer expiry, event), so it stays exact offline. Balance: `SIM=1 npx vitest run src/game/balance.sim.test.ts` plays bots through both rule sets; without events or pitching, contracts reach stage 5 in about the same time as the classic rules. Second round (same day): job slots by stage (1/1/2/2/3, +1 with a Scrum Team), the team's output split evenly over running jobs and clicks going to the focused job; bugs per line by tier (interns 0.05, seniors 0.004) against each client's tolerance, lowering pay down to 40% and costing a star point below 75% quality; one code review per job (a three-round "spot the buggy line" minigame); retainers (30% chance after a clean, on-time delivery: 60% of the payout again over 10 minutes); and two bad events that only spawn for a player who acted in the last minute: the coffee machine breaking (half speed until tapped 6 times or 90 s pass) and prod going down (squash 5 crawling bugs in 15 s, or lose 2 reputation and the bugs land in your jobs). Porting to progression needs new tables and endpoints first. Step 1 of that port (#74): `services/progression/app/domain/studio.py` is a Python copy of the rules, and `tests/test_studio_parity.py` replays games recorded from `studio.ts` (`frontend/src/game/studio.parity.test.ts` writes `tests/fixtures/studio_parity.json`) and checks every outcome and the whole game at checkpoints, number for number. A change to `studio.ts` fails the frontend tests until the fixture is regenerated (`npx vitest run src/game/studio.parity.test.ts -u`) and `studio.py` matches it again. Step 2 (#75): the `studios` table and the contracts endpoints (§6, §7). Step 3 (#76): the http engine calls them and CD sets `rules: "contracts"`, so new games on Azure play contracts.
- **Release 3: The Big Exit.** At Orbital HQ, sell the company: reset LoC, cash, staff, upgrades and stage; gain Angel Investor Shares from `total_cash_earned`; shares give permanent bonuses. Needs a `prestige` column and a shares formula.
- **Polish:** a night/day palette toggle, sound, more stages, achievements.
