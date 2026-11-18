# DEVOLUTION: Technical Spec (the contract between workstreams)

> Change this file through a PR that the owners of every affected workstream review. Code that disagrees with this spec is a bug in one or the other: fix whichever is wrong, in the same PR.

## 1. Architecture

```
 Browser (static UI on Azure Static Web Apps: <prefix>-ui)
   │  fetch() with CORS, origin = the SWA URL only
   ├──────────────► progression  (Container App <prefix>-progression, FastAPI)
   │                    │  owns DB <prefix>-progression-db
   │                    │  HTTP (timeout 2 s) GET /upgrades/{id}, only when buying
   │                    ▼
   └──────────────► catalog      (Container App <prefix>-catalog, FastAPI)
                        owns DB <prefix>-catalog-db
```

- Exactly **two** services, one container each, one database each. Neither service connects to the other's database.
- The browser calls **both** services. It reads the shop from catalog and the game state from progression. Progression calls catalog **only** for purchases, so a catalog outage never blocks coding or idle production.
- Each service is layered: `api/` (FastAPI routes + request/response models) → `domain/` (pure functions, no I/O: **this is the "core logic" the 70% coverage applies to**) → `repo/` (SQL), plus `clients/` (outgoing HTTP, progression only).

## 2. Stack (pin exact versions in `requirements.txt` / `package-lock.json`)

| Part | Choice |
|---|---|
| Services | Python 3.12, FastAPI, uvicorn, pymssql, httpx (progression), pydantic v2 |
| Tests | pytest, pytest-cov, `fastapi.testclient`; repos replaced with in-memory fakes in unit tests |
| Lint/format | ruff (`ruff check`, `ruff format --check`) |
| Security scan | pip-audit, npm audit (recommended by the assignment) |
| Frontend | Vite + React + TypeScript, built to static files; eslint + prettier; vitest for `format.ts` and `price.ts` |
| Local DB | `mcr.microsoft.com/mssql/server:2022-latest` in compose |
| Images | `ghcr.io/<owner>/devolution-progression:<sha>`, `ghcr.io/<owner>/devolution-catalog:<sha>`, built with `provenance: false` |

## 3. Shared conventions (both services)

**Environment variables**

| Var | Service | Example (local) |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | both | `progression-db`, `1433`, `progression`, `sa`, from `.env` |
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

**Errors:** every non-2xx response has the body `{"error":"<snake_code>","message":"<human sentence>"}`. A catch-all handler turns unexpected exceptions into `500 {"error":"internal","message":"Something broke on our side."}` and logs the traceback to stderr (not to the client).

**Migrations:** `services/<svc>/migrations/NNNN_description.sql`, applied in order at startup by `app/migrate.py`. It records applied versions in `schema_migrations(version INT PRIMARY KEY, applied_at DATETIME2)`, applies each file in a transaction, and retries the DB connection with backoff for up to about 90 s (Azure SQL serverless resume, errors 40613 / 20002 / 20003). **Never edit a migration that has been merged. Add a new one.**

**Container:** `python:3.12-slim`, `COPY requirements.txt` then `COPY app/ migrations/` (no `COPY . .`), runs as non-root user `app`, listens on **8000**.

## 4. Game rules (implement in `services/progression/app/domain/economy.py` as pure functions)

**Upgrade effects** (copied from catalog at purchase time):
`click_bonus` (LOC per click, per unit), `lps_bonus` (LOC/s per unit), `multiplier` (global production multiplier, per unit, ≥1.0), `debt` (debt points per unit; negative = refactoring).

For owned upgrades `u` with quantity `q`:
```
base_click  = 1 + Σ q·click_bonus
base_lps    = Σ q·lps_bonus
mult        = Π multiplier^q
debt        = max(0, Σ q·debt)
efficiency  = max(0.25, 100 / (100 + debt))        # 0 debt → 100 %, 100 debt → 50 %, floor 25 %
loc_per_click  = base_click · mult · efficiency
loc_per_second = base_lps   · mult · efficiency
```
Debt only changes when you buy something. So the rate is constant between actions, and idle progress is exact.

**Settling** (runs at the start of every request that reads or changes a game, inside its transaction):
```
elapsed = clamp(now − last_settled_at, 0, OFFLINE_CAP_SECONDS = 8·3600)
gain    = loc_per_second · elapsed
loc += gain; total_loc_earned += gain; last_settled_at = now
```

**Clicks:** `POST /games/{id}/code {"clicks": n}` with `n` clamped to `0..MAX_CLICKS_PER_REQUEST = 60` (the UI sends about every 2 s, so this allows about 30 clicks/s). This isn't anti-cheat. It's a sanity limit for a single-player game.

**Price** of the next unit: `ceil(base_cost · cost_growth^owned_quantity)`. Buy one unit at a time.

**Eras** (from `total_loc_earned`; an era is never lost):
| Era | Name | Threshold |
|---|---|---|
| 1 | The Basement | 0 |
| 2 | The Startup | 10 000 |
| 3 | The AI Revolution | 1 000 000 |

**A purchase is valid if:** the upgrade exists and `is_active` in catalog, `game.era ≥ required_era`, `max_quantity` is null or `owned < max_quantity`, and `loc ≥ price`.

**Snapshot policy:** `owned_upgrades` stores the effect values and name copied from catalog at the **latest** purchase of that upgrade. Catalog edits affect owned upgrades only when the player buys that upgrade again; at that point the whole snapshot (all units) is refreshed. Deleting an upgrade in catalog removes it from the shop but leaves owned copies working. Write this down in decisions.md.

## 5. API: catalog

| Method | Path | Body | Responses |
|---|---|---|---|
| GET | `/health` | | 200 / 503 |
| GET | `/upgrades` | | 200 `[Upgrade]` ordered by `required_era, display_order` |
| GET | `/upgrades/{id}` | | 200 `Upgrade` · 404 `upgrade_not_found` |
| POST | `/upgrades` | `UpgradeIn` | 201 `Upgrade` · 409 `upgrade_exists` · 422 · 401 `admin_key_required` |
| PUT | `/upgrades/{id}` | `UpgradeIn` without `id` | 200 · 404 · 422 · 401 |
| DELETE | `/upgrades/{id}` | | 204 · 404 · 401 |

`Upgrade`:
```json
{"id":"intern","name":"Unpaid Intern","description":"Writes code. Mostly comments.",
 "required_era":1,"base_cost":15,"cost_growth":1.15,"max_quantity":null,
 "click_bonus":0,"lps_bonus":0.5,"multiplier":1.0,"debt":1,"display_order":40}
```
Validation: `id` matches `^[a-z0-9-]{2,40}$`; `required_era` 1–3; `base_cost > 0`; `1.0 ≤ cost_growth ≤ 3.0`; `max_quantity` null or ≥1; `multiplier ≥ 1.0`; `click_bonus, lps_bonus ≥ 0`.
DELETE is a hard delete (progression's snapshot keeps owned copies working).

## 6. API: progression

| Method | Path | Body | Responses |
|---|---|---|---|
| GET | `/health` | | 200 / 503 |
| POST | `/games` | | 201 `GameState` |
| GET | `/games/{id}` | | 200 `GameState` (settled) · 404 `game_not_found` |
| POST | `/games/{id}/code` | `{"clicks": int}` | 200 `GameState` |
| POST | `/games/{id}/purchases` | `{"upgrade_id": str}` | 200 `GameState` · 404 `upgrade_not_found` · 409 `insufficient_loc` / `era_locked` / `max_quantity_reached` · 503 `catalog_unavailable` (timeout or catalog error) |

`GameState`:
```json
{"id":"uuid","loc":1234.5,"total_loc_earned":5678.9,"loc_per_click":2.4,"loc_per_second":12.0,
 "debt":14,"efficiency":0.877,"era":1,"era_name":"The Basement","next_era_at":10000,
 "owned":[{"upgrade_id":"intern","name":"Unpaid Intern","quantity":3}],
 "server_time":"2026-11-20T10:00:00Z"}
```

**Purchase flow (concurrency-safe):**
1. Call catalog `GET /upgrades/{id}` with a 2 s timeout, **outside** the DB transaction. Timeout, connection error or 5xx → `503 catalog_unavailable`. 404 → `404`.
2. `BEGIN TRAN`; `SELECT … FROM games WITH (UPDLOCK, ROWLOCK) WHERE id=@id`; settle; validate; deduct LOC; upsert `owned_upgrades` with the snapshot; `COMMIT`.
3. Two purchases at once on the same game run one after the other because of `UPDLOCK`, so LOC can't be spent twice. Write a test for this.

## 7. Data model (target; `docs/data-model.md` must match the real migrations)

**catalog DB:** `upgrades(id NVARCHAR(40) PK, name NVARCHAR(80), description NVARCHAR(300), required_era TINYINT, base_cost FLOAT, cost_growth FLOAT, max_quantity INT NULL, click_bonus FLOAT, lps_bonus FLOAT, multiplier FLOAT, debt FLOAT, display_order INT, created_at, updated_at)`. Seeded by migration `0002_seed_upgrades.sql` with about 12 upgrades (4 per era, including at least 2 that reduce debt).

**progression DB:**
- `games(id UNIQUEIDENTIFIER PK, loc FLOAT, total_loc_earned FLOAT, last_settled_at DATETIME2, created_at DATETIME2)`
- `owned_upgrades(game_id FK→games, upgrade_id NVARCHAR(40), name NVARCHAR(80), quantity INT, click_bonus FLOAT, lps_bonus FLOAT, multiplier FLOAT, debt FLOAT, updated_at; PK(game_id, upgrade_id))`

`upgrade_id` refers to catalog **by value only**: there's no foreign key across databases.

## 8. Frontend

- `public/config.js` sets `window.DEVOLUTION_CONFIG = {progressionUrl, catalogUrl}`. CD overwrites it with the Azure URLs, and the local one points at `localhost`.
- The LOC counter animates in the browser using `loc_per_second` from the last `GameState`. Every response from the server resets it to the server's value.
- Clicks are grouped and sent every 2 s, before a purchase, and on `visibilitychange`/`pagehide`.
- The displayed price uses the same formula as the server, but the server decides (it returns 409 when the browser's figure is stale).
- Cold start: a `fetch` that fails, or a `503`, shows "Servers are waking up (≈30–60 s)…" and retries with backoff. It never shows a blank screen or a stack trace.
- Number formatting: `1.2K, 3.5M, 8.7B, 1.1T`; whole numbers below 1 000.
