-- Catalog definitions (spec §5, §7). Seed data comes in 0002.

CREATE TABLE stages (
    number      TINYINT       NOT NULL PRIMARY KEY CHECK (number BETWEEN 1 AND 5),
    name        NVARCHAR(80)  NOT NULL,
    description NVARCHAR(300) NOT NULL DEFAULT '',
    cost        FLOAT         NOT NULL CHECK (cost >= 0),
    updated_at  DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE tiers (
    id            NVARCHAR(40)  NOT NULL PRIMARY KEY,
    name          NVARCHAR(80)  NOT NULL,
    description   NVARCHAR(300) NOT NULL DEFAULT '',
    display_order INT           NOT NULL DEFAULT 0,
    unlock_stage  TINYINT       NOT NULL,
    home_stage    TINYINT       NOT NULL,
    base_cost     FLOAT         NOT NULL CHECK (base_cost > 0),
    cost_growth   FLOAT         NOT NULL CHECK (cost_growth BETWEEN 1.0 AND 3.0),
    lps           FLOAT         NOT NULL CHECK (lps >= 0),
    wage          FLOAT         NOT NULL CHECK (wage >= 0),
    global_mult   FLOAT         NOT NULL DEFAULT 1.0 CHECK (global_mult >= 1.0),
    max_quantity  INT           NULL CHECK (max_quantity IS NULL OR max_quantity >= 1),
    created_at    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT ck_tiers_stages CHECK (unlock_stage >= 1 AND unlock_stage <= home_stage AND home_stage <= 5)
);

CREATE TABLE upgrades (
    id             NVARCHAR(40)  NOT NULL PRIMARY KEY,
    name           NVARCHAR(80)  NOT NULL,
    description    NVARCHAR(300) NOT NULL DEFAULT '',
    category       NVARCHAR(20)  NOT NULL CHECK (category IN ('hardware', 'management', 'tech')),
    required_stage TINYINT       NOT NULL CHECK (required_stage BETWEEN 1 AND 5),
    cost_loc       FLOAT         NOT NULL CHECK (cost_loc > 0),
    effect         NVARCHAR(20)  NOT NULL
        CHECK (effect IN ('click_add', 'click_mult', 'tier_mult', 'billing_mult', 'wage_mult', 'remote_add')),
    target_tier    NVARCHAR(40)  NULL,
    value          FLOAT         NOT NULL,
    display_order  INT           NOT NULL DEFAULT 0,
    created_at     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT ck_upgrades_target CHECK (target_tier IS NULL OR effect = 'tier_mult')
);
