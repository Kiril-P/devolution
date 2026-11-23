CREATE TABLE upgrades (
    id            NVARCHAR(40)  NOT NULL PRIMARY KEY,
    name          NVARCHAR(80)  NOT NULL,
    description   NVARCHAR(300) NOT NULL DEFAULT '',
    required_era  TINYINT       NOT NULL,
    base_cost     FLOAT         NOT NULL,
    cost_growth   FLOAT         NOT NULL,
    max_quantity  INT           NULL,
    click_bonus   FLOAT         NOT NULL DEFAULT 0,
    lps_bonus     FLOAT         NOT NULL DEFAULT 0,
    multiplier    FLOAT         NOT NULL DEFAULT 1.0,
    debt          FLOAT         NOT NULL DEFAULT 0,
    display_order INT           NOT NULL DEFAULT 0,
    created_at    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    updated_at    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);
