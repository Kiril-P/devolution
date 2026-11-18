# Data Model

> **TODO(B, C):** this is the *target* model from `docs/spec.md` §7. Update it so it matches the real migration files once they're merged. The assignment grades whether this file matches the migrations.

Two databases, one per service. There's no foreign key between them: `owned_upgrades.upgrade_id` refers to `upgrades.id` **by value**, and stores a copy of its effects (snapshot policy, spec §4).

```mermaid
erDiagram
    %% progression DB
    GAMES ||--o{ OWNED_UPGRADES : owns
    GAMES {
        uniqueidentifier id PK
        float loc
        float total_loc_earned
        datetime2 last_settled_at
        datetime2 created_at
    }
    OWNED_UPGRADES {
        uniqueidentifier game_id PK, FK
        nvarchar upgrade_id PK "catalog id, by value"
        nvarchar name "snapshot"
        int quantity
        float click_bonus "snapshot"
        float lps_bonus "snapshot"
        float multiplier "snapshot"
        float debt "snapshot"
        datetime2 updated_at
    }
    %% catalog DB
    UPGRADES {
        nvarchar id PK
        nvarchar name
        nvarchar description
        tinyint required_era
        float base_cost
        float cost_growth
        int max_quantity "NULL = unlimited"
        float click_bonus
        float lps_bonus
        float multiplier
        float debt
        int display_order
        datetime2 created_at
        datetime2 updated_at
    }
```

Both databases also have `schema_migrations(version INT PK, applied_at DATETIME2)`, which the migration runner maintains.
