# Data Model

> **TODO(B, C):** this is the *target* model from `docs/spec.md` §7 (spec rev 2). Update it so it matches the real migration files once they're merged. The assignment grades whether this file matches the migrations.

Two databases, one per service. **catalog** holds definitions (what can exist); **progression** holds games (what one player has). There's no foreign key between them: `owned_tiers.tier_id`, `owned_upgrades.upgrade_id` and `games.stage` refer to catalog **by value**, and the owned rows store a copy of the numbers they need (snapshot policy, spec §4.7).

```mermaid
erDiagram
    %% progression DB
    GAMES ||--o{ OWNED_TIERS : employs
    GAMES ||--o{ OWNED_UPGRADES : owns
    GAMES ||--o| STUDIOS : "plays contracts"
    GAMES {
        uniqueidentifier id PK
        tinyint stage "1-5, catalog stage number by value"
        float loc
        float cash
        float total_loc_earned
        float total_cash_earned
        datetime2 last_settled_at
        datetime2 created_at
    }
    OWNED_TIERS {
        uniqueidentifier game_id PK, FK
        nvarchar tier_id PK "catalog id, by value"
        nvarchar name "snapshot"
        int quantity
        float lps "snapshot"
        float wage "snapshot"
        tinyint home_stage "snapshot"
        float global_mult "snapshot"
        datetime2 updated_at
    }
    OWNED_UPGRADES {
        uniqueidentifier game_id PK, FK
        nvarchar upgrade_id PK "catalog id, by value"
        nvarchar name "snapshot"
        nvarchar effect "snapshot"
        nvarchar target_tier "snapshot, NULL = all"
        float value "snapshot"
        datetime2 purchased_at
    }
    STUDIOS {
        uniqueidentifier game_id PK, FK
        nvarchar state "JSON (ISJSON check), the contracts studio"
        datetime2 updated_at
    }
    %% catalog DB
    STAGES {
        tinyint number PK "1-5"
        nvarchar name
        nvarchar description
        float cost
        datetime2 updated_at
    }
    TIERS {
        nvarchar id PK
        nvarchar name
        nvarchar description
        int display_order
        tinyint unlock_stage
        tinyint home_stage
        float base_cost
        float cost_growth
        float lps
        float wage
        float global_mult
        int max_quantity "NULL = unlimited"
        datetime2 created_at
        datetime2 updated_at
    }
    UPGRADES {
        nvarchar id PK
        nvarchar name
        nvarchar description
        nvarchar category "hardware | management | tech"
        tinyint required_stage
        float cost_loc
        nvarchar effect "click_add | click_mult | tier_mult | billing_mult | wage_mult | remote_add"
        nvarchar target_tier "NULL = all tiers"
        float value
        int display_order
        datetime2 created_at
        datetime2 updated_at
    }
```

Both databases also have `schema_migrations(version INT PK, applied_at DATETIME2)`, which the migration runner maintains.
