-- Catalog definitions (spec §5, §7). Seed data comes in 0002.
-- Every constraint is named, so later migrations can alter or drop it by name.

CREATE TABLE stages (
    number      TINYINT       NOT NULL CONSTRAINT pk_stages PRIMARY KEY
                              CONSTRAINT ck_stages_number CHECK (number BETWEEN 1 AND 5),
    name        NVARCHAR(80)  NOT NULL CONSTRAINT ck_stages_name CHECK (LEN(name) >= 1),
    description NVARCHAR(300) NOT NULL CONSTRAINT df_stages_description DEFAULT '',
    cost        FLOAT         NOT NULL CONSTRAINT ck_stages_cost CHECK (cost >= 0),
    updated_at  DATETIME2     NOT NULL CONSTRAINT df_stages_updated_at DEFAULT SYSUTCDATETIME(),
    -- Stage 1 is where every game starts, so it costs nothing (spec §5).
    CONSTRAINT ck_stages_first_free CHECK (number <> 1 OR cost = 0)
);

CREATE TABLE tiers (
    id            NVARCHAR(40)  NOT NULL CONSTRAINT pk_tiers PRIMARY KEY,
    name          NVARCHAR(80)  NOT NULL CONSTRAINT ck_tiers_name CHECK (LEN(name) >= 1),
    description   NVARCHAR(300) NOT NULL CONSTRAINT df_tiers_description DEFAULT '',
    display_order INT           NOT NULL CONSTRAINT df_tiers_display_order DEFAULT 0,
    unlock_stage  TINYINT       NOT NULL,
    home_stage    TINYINT       NOT NULL,
    base_cost     FLOAT         NOT NULL CONSTRAINT ck_tiers_base_cost CHECK (base_cost > 0),
    cost_growth   FLOAT         NOT NULL
        CONSTRAINT ck_tiers_cost_growth CHECK (cost_growth BETWEEN 1.0 AND 3.0),
    lps           FLOAT         NOT NULL CONSTRAINT ck_tiers_lps CHECK (lps >= 0),
    wage          FLOAT         NOT NULL CONSTRAINT ck_tiers_wage CHECK (wage >= 0),
    global_mult   FLOAT         NOT NULL CONSTRAINT df_tiers_global_mult DEFAULT 1.0
                                CONSTRAINT ck_tiers_global_mult CHECK (global_mult >= 1.0),
    max_quantity  INT           NULL
        CONSTRAINT ck_tiers_max_quantity CHECK (max_quantity IS NULL OR max_quantity >= 1),
    created_at    DATETIME2     NOT NULL CONSTRAINT df_tiers_created_at DEFAULT SYSUTCDATETIME(),
    updated_at    DATETIME2     NOT NULL CONSTRAINT df_tiers_updated_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT ck_tiers_stages CHECK (unlock_stage >= 1 AND unlock_stage <= home_stage AND home_stage <= 5)
);

CREATE TABLE upgrades (
    id             NVARCHAR(40)  NOT NULL CONSTRAINT pk_upgrades PRIMARY KEY,
    name           NVARCHAR(80)  NOT NULL CONSTRAINT ck_upgrades_name CHECK (LEN(name) >= 1),
    description    NVARCHAR(300) NOT NULL CONSTRAINT df_upgrades_description DEFAULT '',
    category       NVARCHAR(20)  NOT NULL
        CONSTRAINT ck_upgrades_category CHECK (category IN ('hardware', 'management', 'tech')),
    required_stage TINYINT       NOT NULL
        CONSTRAINT ck_upgrades_required_stage CHECK (required_stage BETWEEN 1 AND 5),
    cost_loc       FLOAT         NOT NULL CONSTRAINT ck_upgrades_cost_loc CHECK (cost_loc > 0),
    effect         NVARCHAR(20)  NOT NULL
        CONSTRAINT ck_upgrades_effect CHECK (effect IN
            ('click_add', 'click_mult', 'tier_mult', 'billing_mult', 'wage_mult', 'remote_add')),
    target_tier    NVARCHAR(40)  NULL,
    value          FLOAT         NOT NULL,
    display_order  INT           NOT NULL CONSTRAINT df_upgrades_display_order DEFAULT 0,
    created_at     DATETIME2     NOT NULL CONSTRAINT df_upgrades_created_at DEFAULT SYSUTCDATETIME(),
    updated_at     DATETIME2     NOT NULL CONSTRAINT df_upgrades_updated_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT ck_upgrades_target CHECK (target_tier IS NULL OR effect = 'tier_mult'),
    -- Value ranges per effect (spec §4.6), so a seed typo or an editor bug can't store
    -- e.g. wage_mult 9 or click_mult 0.
    CONSTRAINT ck_upgrades_value CHECK (
           (effect = 'click_add' AND value > 0)
        OR (effect IN ('click_mult', 'tier_mult', 'billing_mult') AND value >= 1)
        OR (effect = 'wage_mult' AND value BETWEEN 0.1 AND 1)
        OR (effect = 'remote_add' AND value BETWEEN 0 AND 0.5))
);
