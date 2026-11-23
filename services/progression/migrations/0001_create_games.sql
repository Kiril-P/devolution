CREATE TABLE games (
    id               UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
    loc              FLOAT            NOT NULL DEFAULT 0,
    total_loc_earned FLOAT            NOT NULL DEFAULT 0,
    last_settled_at  DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    created_at       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE owned_upgrades (
    game_id     UNIQUEIDENTIFIER NOT NULL REFERENCES games(id),
    upgrade_id  NVARCHAR(40)     NOT NULL,
    name        NVARCHAR(80)     NOT NULL,
    quantity    INT              NOT NULL,
    click_bonus FLOAT            NOT NULL DEFAULT 0,
    lps_bonus   FLOAT            NOT NULL DEFAULT 0,
    multiplier  FLOAT            NOT NULL DEFAULT 1.0,
    debt        FLOAT            NOT NULL DEFAULT 0,
    updated_at  DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    PRIMARY KEY (game_id, upgrade_id)
);
