-- Games and what they own (spec §6, §7). tier_id / upgrade_id / stage refer to
-- catalog by value only: no foreign keys across databases.

CREATE TABLE games (
    id                UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
    stage             TINYINT          NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 5),
    loc               FLOAT            NOT NULL DEFAULT 0,
    cash              FLOAT            NOT NULL DEFAULT 0,
    total_loc_earned  FLOAT            NOT NULL DEFAULT 0,
    total_cash_earned FLOAT            NOT NULL DEFAULT 0,
    last_settled_at   DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    created_at        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE owned_tiers (
    game_id     UNIQUEIDENTIFIER NOT NULL REFERENCES games(id),
    tier_id     NVARCHAR(40)     NOT NULL,
    name        NVARCHAR(80)     NOT NULL,
    quantity    INT              NOT NULL CHECK (quantity >= 0),
    lps         FLOAT            NOT NULL,
    wage        FLOAT            NOT NULL,
    home_stage  TINYINT          NOT NULL,
    global_mult FLOAT            NOT NULL DEFAULT 1.0,
    updated_at  DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    PRIMARY KEY (game_id, tier_id)
);

CREATE TABLE owned_upgrades (
    game_id      UNIQUEIDENTIFIER NOT NULL REFERENCES games(id),
    upgrade_id   NVARCHAR(40)     NOT NULL,
    name         NVARCHAR(80)     NOT NULL,
    effect       NVARCHAR(20)     NOT NULL,
    target_tier  NVARCHAR(40)     NULL,
    value        FLOAT            NOT NULL,
    purchased_at DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    PRIMARY KEY (game_id, upgrade_id)
);
