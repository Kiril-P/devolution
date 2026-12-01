# Data Model

Matches the migration files (spec rev 3, `docs/spec.md` §7). Two databases, one per service. **catalog** holds every definition the game uses; **progression** holds one row per saved game. There's no foreign key between them: a save refers to definitions by id (`"genre:social-media"`, `"qa-automation"`), and progression reads the definitions from catalog over HTTP (`GET /content`) when it checks a save.

Both services keep their item JSON whole in one `NVARCHAR(MAX)` column with an `ISJSON` check. The shapes are defined in `frontend/src/game/model.ts`; catalog's `definition_problem` and progression's `validate_transition` check them in Python before anything is stored.

```mermaid
erDiagram
    %% catalog DB
    DEFINITIONS {
        nvarchar20 kind PK "balance, role, office, upgrade, genre, topic, platform, feature, contract, rival, event, challenge, achievement"
        nvarchar40 id PK "^[a-z0-9-]{2,40}$; the balance row is 'default'"
        nvarcharmax data "the item as JSON (ISJSON = 1)"
        int display_order "the item's order field, else its index x 10"
        datetime2 created_at
        datetime2 updated_at
    }
    %% progression DB
    SAVES {
        nvarchar36 id PK "uuid4, picked by the server"
        int revision "starts at 1, +1 per accepted PUT"
        nvarcharmax data "the Save as JSON (ISJSON = 1)"
        datetime2 created_at
        datetime2 updated_at "elapsed time for the next check is measured from here"
    }
    SAVE_EVENTS {
        bigint id PK "identity"
        char12 game "first 12 hex of sha256(save id), never the id"
        nvarchar30 type "level_up, hired, app_shipped, month, save_rejected..."
        datetime2 at "server time it was recorded"
        float day "in-game day"
        int level "studio level"
        nvarcharmax data "studio state + event details + build as JSON (ISJSON = 1)"
    }
```

`save_events` has no foreign key to `saves`: `game` is a one-way hash of the save id, so the table can be read without giving anyone the key to a game.

## catalog: `definitions`

| Column | Type | Constraint |
|---|---|---|
| `kind` | NVARCHAR(20) | `ck_definitions_kind`: one of the 13 kinds |
| `id` | NVARCHAR(40) | `ck_definitions_id`: at least 2 characters, only `a-z`, `0-9` and `-` |
| `data` | NVARCHAR(MAX) | `ck_definitions_data`: `ISJSON(data) = 1` |
| `display_order` | INT | default 0 |
| `created_at`, `updated_at` | DATETIME2 | default `SYSUTCDATETIME()` |
| | | `pk_definitions` PRIMARY KEY (`kind`, `id`); `ck_definitions_balance`: `kind <> 'balance' OR id = 'default'` |

- `0003_v3_definitions.sql` drops the Release 1 tables (`upgrades`, `tiers`, `stages`) and creates `definitions`.
- `0004_v3_seed.sql` inserts the 249 default rows.
- `0005_app_roi.sql` sets app ROI to 1.3 / 1.6 / 1.9 in the balance row, only where a value still has the old default (written by hand).
- `0006_balance_pass.sql` upserts the 47 definitions the first balance pass changed or added (4 roles, the Tech Campus, 36 training upgrades, 6 click upgrades): each row is updated if it exists, inserted if not. Other rows are not touched.
- 0004 and 0006 are generated: `node frontend/scripts/export-content.ts services/catalog/tests/fixtures/content.json`, then `python services/catalog/scripts/gen_seed.py NNNN_description` writes the next migration with only the rows that differ from the earlier seeds.
- `0007_level_gates.sql` changes the default rows in place with `JSON_MODIFY`: a `level` on every genre, topic, platform, feature and office, `system_levels` and `level_titles` on the balance, and the new levels of roles, upgrades and app sizes (spec §4 "Levels"). A value that differs from its earlier default is left alone. `services/catalog/tests/test_seed.py` replays 0004 and the later migrations and checks the result is the fixture.
- `0008_desks_remote.sql` (hand-written, #111) changes the seed in place with `JSON_MODIFY`, touching only its own keys: each office's `cap` becomes `desks` + `remote` (an office added in the editor keeps its cap as remote seats), the balance gains `remote_output` and loses `qa_tester_speedup`, the `qa-tester` and `ai-debugger` roles are deleted and an `ai-debugger` R&D upgrade is inserted.
- `0011_paid_upfront.sql` (generated) upserts the balance row: `paid_lifetime` 0.7 (new), `paid_launch_share` 0.35 (was 0.25).
- `0012_apps_grow_with_studio.sql` (generated) upserts the balance row: each app size gains `target_seconds` (60 / 240 / 600) and medium and large apps give 12 and 40 XP (were 3 and 8).
- `0013_pacing_balance.sql` (generated) upserts the balance row: 1.5 real seconds per game day (was 2), and XP uses `50 × (level − 1)^2` (was `40 × (level − 1)^2.2`).
- `0014_must_have_features.sql` (generated) upserts the balance and feature rows for the early-2000s must-have schedule, changes the missing-feature multiplier to 0.85 (15% loss), and retunes app XP for the 150–200 minute casual balance target.
- `0015_medium_apps_level_3.sql` (generated) upserts the balance row to open medium apps at studio level 3, preserving the balance values from migrations 0013 and 0014.

## progression: `saves`

| Column | Type | Constraint |
|---|---|---|
| `id` | NVARCHAR(36) | `pk_saves` |
| `revision` | INT | `ck_saves_revision`: `>= 1` |
| `data` | NVARCHAR(MAX) | `ck_saves_data`: `ISJSON(data) = 1` |
| `created_at`, `updated_at` | DATETIME2 | defaults `df_saves_created_at`, `df_saves_updated_at` |

- `0003_v3_saves.sql` drops the Release 1/2 tables (`studios`, `owned_upgrades`, `owned_tiers`, `games`, children first) and creates `saves`. Games from before v3 are not carried over.

## progression: `save_events`

| Column | Type | Constraint |
|---|---|---|
| `id` | BIGINT IDENTITY | `pk_save_events` |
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

## What a save holds

One JSON object (`Save` in `model.ts`): the seed, the in-game `day`, `cash`, the LOC `bank`, `xp`, the `office`, `staff` counts by role, owned `upgrades`, R&D `unlocked` keys, `researched` genres and `known_pairs`, the contract `offers` on the board, `projects` in progress (each with its LOC, bug counts and either a contract or an app spec), published `apps` (with the numbers fixed at launch and the revenue earned so far), `achievements`, payroll state (`paid_month`, `strike`), `news` headlines and lifetime `stats`.
