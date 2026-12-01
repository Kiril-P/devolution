# Data Model

Matches the migration files (spec rev 3, `docs/spec.md` §7). Two databases, one per service. **catalog** holds every definition the game uses; **progression** holds one row per saved game. There's no foreign key between them: a save refers to definitions by id (`"genre:social-media"`, `"qa-automation"`), and progression reads the definitions from catalog over HTTP (`GET /content`) when it checks a save.

Both services keep their item JSON whole in one `NVARCHAR(MAX)` column with an `ISJSON` check. The shapes are defined in `frontend/src/game/model.ts`; catalog's `definition_problem` and progression's `validate_transition` check them in Python before anything is stored.

Each database also has `schema_migrations`, which the migration runner (`app/migrate.py`, the same in both services) creates before the first migration. It records which `NNNN_*.sql` files have run, so each file runs once, at service start-up, in one transaction.

### catalog database

```mermaid
erDiagram
    DEFINITIONS {
        nvarchar20 kind PK "ck_definitions_kind: one of 13 kinds"
        nvarchar40 id PK "ck_definitions_id: ^[a-z0-9-]{2,40}$; ck_definitions_balance: the balance row is 'default'"
        nvarcharmax data "ck_definitions_data: ISJSON(data) = 1"
        int display_order "default 0: the item's order field, else its index x 10"
        datetime2 created_at "default SYSUTCDATETIME()"
        datetime2 updated_at "default SYSUTCDATETIME()"
    }
    SCHEMA_MIGRATIONS {
        int version PK "NNNN of the migration file"
        datetime2 applied_at "default SYSUTCDATETIME()"
    }
```

### progression database

```mermaid
erDiagram
    SAVES {
        nvarchar36 id PK "uuid4, picked by the server"
        int revision "ck_saves_revision: >= 1; +1 per accepted PUT"
        nvarcharmax data "ck_saves_data: the Save as JSON (ISJSON = 1)"
        datetime2 created_at "default SYSUTCDATETIME()"
        datetime2 updated_at "default SYSUTCDATETIME(); elapsed time for the next check is measured from here"
    }
    SAVE_EVENTS {
        bigint id PK "identity"
        char12 game "first 12 hex of sha256(save id), never the id"
        nvarchar30 type "level_up, hired, app_shipped, month, save_rejected..."
        datetime2 at "default SYSUTCDATETIME(): server time it was recorded"
        float day "in-game day"
        int level "studio level"
        nvarcharmax data "ck_save_events_data: studio state + event details + build as JSON (ISJSON = 1)"
    }
    SCHEMA_MIGRATIONS {
        int version PK "NNNN of the migration file"
        datetime2 applied_at "default SYSUTCDATETIME()"
    }
```

No table has a foreign key. `save_events` has none to `saves`: `game` is a one-way hash of the save id, so the table can be read without giving anyone the key to a game. Apart from the primary keys, the only indexes are the two on `save_events` (below).

## catalog: `definitions`

| Column | Type | Constraint |
|---|---|---|
| `kind` | NVARCHAR(20) | `ck_definitions_kind`: one of the 13 kinds `balance`, `role`, `office`, `upgrade`, `genre`, `topic`, `platform`, `feature`, `contract`, `rival`, `event`, `challenge`, `achievement` |
| `id` | NVARCHAR(40) | `ck_definitions_id`: at least 2 characters, only `a-z`, `0-9` and `-` (binary collation, so `A-Z` doesn't pass) |
| `data` | NVARCHAR(MAX) | `ck_definitions_data`: `ISJSON(data) = 1` |
| `display_order` | INT | `df_definitions_display_order`: default 0 |
| `created_at`, `updated_at` | DATETIME2 | `df_definitions_created_at`, `df_definitions_updated_at`: default `SYSUTCDATETIME()` |
| | | `pk_definitions` PRIMARY KEY (`kind`, `id`); `ck_definitions_balance`: `kind <> 'balance' OR id = 'default'` |

- `0001_create_definitions.sql` and `0002_seed.sql` are Release 1: the `stages`, `tiers` and `upgrades` tables and their seed. 0003 drops them.
- `0003_v3_definitions.sql` drops the Release 1 tables (`upgrades`, `tiers`, `stages`) and creates `definitions`.
- `0004_v3_seed.sql` inserts the 249 default rows.
- `0005_app_roi.sql` sets app ROI to 1.3 / 1.6 / 1.9 in the balance row, only where a value still has the old default (written by hand).
- `0006_balance_pass.sql` upserts the 47 definitions the first balance pass changed or added (4 roles, the Tech Campus, 36 training upgrades, 6 click upgrades): each row is updated if it exists, inserted if not. Other rows are not touched.
- 0004 and 0006 are generated: `node frontend/scripts/export-content.ts services/catalog/tests/fixtures/content.json`, then `python services/catalog/scripts/gen_seed.py NNNN_description` writes the next migration with only the rows that differ from the earlier seeds.
- `0007_level_gates.sql` changes the default rows in place with `JSON_MODIFY`: a `level` on every genre, topic, platform, feature and office, `system_levels` and `level_titles` on the balance, and the new levels of roles, upgrades and app sizes (spec §4 "Levels"). A value that differs from its earlier default is left alone. `services/catalog/tests/test_seed.py` replays 0004 and the later migrations and checks the result is the fixture.
- `0008_desks_remote.sql` (hand-written, #111) changes the seed in place with `JSON_MODIFY`, touching only its own keys: each office's `cap` becomes `desks` + `remote` (an office added in the editor keeps its cap as remote seats), the balance gains `remote_output` and loses `qa_tester_speedup`, the `qa-tester` and `ai-debugger` roles are deleted and an `ai-debugger` R&D upgrade is inserted.
- `0009_click_power.sql` (generated) upserts the six click upgrades: the new `click_team` effect at 4–12% of the team's LOC/s per click, gated at levels 1, 3, 5, 8, 12 and 16 (`docs/game-design-v3.md`, click power buff).
- `0010_level_not_year.sql` (generated) upserts the nine definitions that still waited for a date (five late roles, the Orbital HQ, Four-Day Week, AR Glasses and the AI Assistant feature): each now opens at a studio level (11–19) and its price, not on its year.
- `0011_paid_upfront.sql` (generated) upserts the balance row: `paid_lifetime` 0.7 (new), `paid_launch_share` 0.35 (was 0.25).
- `0012_apps_grow_with_studio.sql` (generated) upserts the balance row: each app size gains `target_seconds` (60 / 240 / 600) and medium and large apps give 12 and 40 XP (were 3 and 8).
- `0013_pacing_balance.sql` (generated) upserts the balance row: 1.5 real seconds per game day (was 2), and XP uses `50 × (level − 1)^2` (was `40 × (level − 1)^2.2`).
- `0014_must_have_features.sql` (generated) upserts the balance and feature rows for the early-2000s must-have schedule, changes the missing-feature multiplier to 0.85 (15% loss), and retunes XP for the 150–200 minute casual balance target: `xp_power` 2.02 (was 2) and large apps give 35 XP (was 40).

## progression: `saves`

| Column | Type | Constraint |
|---|---|---|
| `id` | NVARCHAR(36) | `pk_saves` PRIMARY KEY |
| `revision` | INT | `ck_saves_revision`: `>= 1` |
| `data` | NVARCHAR(MAX) | `ck_saves_data`: `ISJSON(data) = 1` |
| `created_at`, `updated_at` | DATETIME2 | `df_saves_created_at`, `df_saves_updated_at`: default `SYSUTCDATETIME()` |

- `0001_create_games.sql` and `0002_create_studios.sql` are Release 1/2: `games`, `owned_tiers`, `owned_upgrades` and `studios` (the only foreign keys there ever were, to `games`).
- `0003_v3_saves.sql` drops the Release 1/2 tables (`studios`, `owned_upgrades`, `owned_tiers`, `games`, children first) and creates `saves`. Games from before v3 are not carried over.

## progression: `save_events`

| Column | Type | Constraint |
|---|---|---|
| `id` | BIGINT IDENTITY(1, 1) | `pk_save_events` PRIMARY KEY |
| `game` | CHAR(12) | first 12 hex digits of sha256(save id) |
| `type` | NVARCHAR(30) | the event type (`docs/spec.md` §6 "Balancing telemetry") |
| `at` | DATETIME2 | default `df_save_events_at` (`SYSUTCDATETIME()`) |
| `day` | FLOAT | in-game day |
| `level` | INT | studio level |
| `data` | NVARCHAR(MAX) | `ck_save_events_data`: `ISJSON(data) = 1` |
| | | index `ix_save_events_type_at` on (`type`, `at`) |
| | | index `ix_save_events_game` on (`game`, `id`) |

- `0004_save_events.sql` (#126) creates it. `app/domain/telemetry.py` makes the rows from each accepted (or rejected) save.
- `0005_save_events_game.sql` adds the index for one game's events (`?game=`). The browser's own events (`POST /telemetry/client`: sessions, windows, tutorial steps, errors, save problems) go in the same table.
- `data` also records which build of the game each event came from, without a migration: `build` (the server's short git SHA, `APP_BUILD`, or `dev`) on every event; `client_build` on a browser event whose bundle is a different build (a stale tab); `smoke: true` on the `game_started` of a game the deploy smoke test made. `?build=` filters with `JSON_VALUE(data, '$.build')`, so it reads `data` row by row (no index): fine at playtest size, and other filters (`game`, `since`) narrow it first. Rows from before this have no `build` and count as `unknown`.

## Both databases: `schema_migrations`

| Column | Type | Constraint |
|---|---|---|
| `version` | INT | `pk_schema_migrations` PRIMARY KEY |
| `applied_at` | DATETIME2 | `df_schema_migrations_applied_at`: default `SYSUTCDATETIME()` |

Created by `app/migrate.py` (`IF OBJECT_ID('schema_migrations') IS NULL CREATE TABLE ...`), not by a migration file. `services/*/tests/test_data_model_doc.py` checks that this file names every migration file and every constraint and index on the tables that still exist.

## What a save holds

One JSON object (`Save` in `model.ts`): the seed, the in-game `day`, `cash`, the LOC `bank`, `xp`, the `office`, `staff` counts by role, owned `upgrades`, R&D `unlocked` keys, `researched` genres and `known_pairs`, the contract `offers` on the board, `projects` in progress (each with its LOC, bug counts and either a contract or an app spec), published `apps` (with the numbers fixed at launch and the revenue earned so far), `achievements`, payroll state (`paid_month`, `strike`), `news` headlines and lifetime `stats`.
