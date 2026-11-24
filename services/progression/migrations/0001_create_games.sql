-- Games and what they own (spec §6, §7). tier_id / upgrade_id / stage refer to
-- catalog by value only: no foreign keys across databases.
-- Every constraint is named, so later migrations can alter or drop it by name.

CREATE TABLE games (
    id                UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_games PRIMARY KEY,
    stage             TINYINT          NOT NULL CONSTRAINT df_games_stage DEFAULT 1
                                       CONSTRAINT ck_games_stage CHECK (stage BETWEEN 1 AND 5),
    -- Balances never go below zero (spec §4.4, §6): a settle or locking bug fails the
    -- transaction instead of storing a negative balance.
    loc               FLOAT            NOT NULL CONSTRAINT df_games_loc DEFAULT 0
                                       CONSTRAINT ck_games_loc CHECK (loc >= 0),
    cash              FLOAT            NOT NULL CONSTRAINT df_games_cash DEFAULT 0
                                       CONSTRAINT ck_games_cash CHECK (cash >= 0),
    total_loc_earned  FLOAT            NOT NULL CONSTRAINT df_games_total_loc DEFAULT 0,
    total_cash_earned FLOAT            NOT NULL CONSTRAINT df_games_total_cash DEFAULT 0,
    last_settled_at   DATETIME2        NOT NULL CONSTRAINT df_games_last_settled_at DEFAULT SYSUTCDATETIME(),
    created_at        DATETIME2        NOT NULL CONSTRAINT df_games_created_at DEFAULT SYSUTCDATETIME()
);

CREATE TABLE owned_tiers (
    game_id     UNIQUEIDENTIFIER NOT NULL,
    tier_id     NVARCHAR(40)     NOT NULL,
    name        NVARCHAR(80)     NOT NULL,
    quantity    INT              NOT NULL CONSTRAINT ck_owned_tiers_quantity CHECK (quantity >= 0),
    lps         FLOAT            NOT NULL,
    wage        FLOAT            NOT NULL,
    home_stage  TINYINT          NOT NULL,
    global_mult FLOAT            NOT NULL CONSTRAINT df_owned_tiers_global_mult DEFAULT 1.0,
    updated_at  DATETIME2        NOT NULL CONSTRAINT df_owned_tiers_updated_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT pk_owned_tiers PRIMARY KEY (game_id, tier_id),
    CONSTRAINT fk_owned_tiers_game FOREIGN KEY (game_id) REFERENCES games(id)
);

CREATE TABLE owned_upgrades (
    game_id      UNIQUEIDENTIFIER NOT NULL,
    upgrade_id   NVARCHAR(40)     NOT NULL,
    name         NVARCHAR(80)     NOT NULL,
    effect       NVARCHAR(20)     NOT NULL,
    target_tier  NVARCHAR(40)     NULL,
    value        FLOAT            NOT NULL,
    purchased_at DATETIME2        NOT NULL CONSTRAINT df_owned_upgrades_purchased_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT pk_owned_upgrades PRIMARY KEY (game_id, upgrade_id),
    CONSTRAINT fk_owned_upgrades_game FOREIGN KEY (game_id) REFERENCES games(id)
);
