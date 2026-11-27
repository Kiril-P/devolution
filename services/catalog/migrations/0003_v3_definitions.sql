-- v3 studio tycoon (docs/game-design-v3.md): the definitions change shape completely,
-- so the old stages, tiers and upgrades tables go and one generic table replaces them.
-- Each row is one definition stored as the exact JSON the browser uses
-- (frontend/src/game/model.ts); app/domain/catalog.py validates the shape per kind.
-- Seed data comes in 0004.

DROP TABLE IF EXISTS upgrades;
DROP TABLE IF EXISTS tiers;
DROP TABLE IF EXISTS stages;

CREATE TABLE definitions (
    kind          NVARCHAR(20)  NOT NULL
        CONSTRAINT ck_definitions_kind CHECK (kind IN (
            'balance', 'role', 'office', 'upgrade', 'genre', 'topic', 'platform',
            'feature', 'contract', 'rival', 'event', 'challenge', 'achievement')),
    -- Same rule as the API: ^[a-z0-9-]{2,40}$ (binary collation so A-Z is not a-z).
    id            NVARCHAR(40)  NOT NULL
        CONSTRAINT ck_definitions_id CHECK (
            LEN(id) >= 2 AND id NOT LIKE N'%[^a-z0-9-]%' COLLATE Latin1_General_BIN2),
    data          NVARCHAR(MAX) NOT NULL
        CONSTRAINT ck_definitions_data CHECK (ISJSON(data) = 1),
    display_order INT           NOT NULL CONSTRAINT df_definitions_display_order DEFAULT 0,
    created_at    DATETIME2     NOT NULL CONSTRAINT df_definitions_created_at DEFAULT SYSUTCDATETIME(),
    updated_at    DATETIME2     NOT NULL CONSTRAINT df_definitions_updated_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT pk_definitions PRIMARY KEY (kind, id),
    -- Balance is one object, so its only row is (balance, default).
    CONSTRAINT ck_definitions_balance CHECK (kind <> 'balance' OR id = 'default')
);
