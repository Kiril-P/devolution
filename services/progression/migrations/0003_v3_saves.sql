-- v3 (docs/game-design-v3.md, option A): the browser runs the game and progression
-- stores each player's whole save as JSON, checked by app/domain/saves.py before every
-- write. The server-side game tables of 0001 and 0002 are gone: old games can't be
-- played by the new rules, so they are dropped rather than converted.
-- Children first: studios and owned_* point at games.

DROP TABLE studios;
DROP TABLE owned_upgrades;
DROP TABLE owned_tiers;
DROP TABLE games;

CREATE TABLE saves (
    id         NVARCHAR(36)  NOT NULL CONSTRAINT pk_saves PRIMARY KEY,
    -- Every accepted write adds one; a write must name the revision it builds on.
    revision   INT           NOT NULL CONSTRAINT ck_saves_revision CHECK (revision >= 1),
    data       NVARCHAR(MAX) NOT NULL CONSTRAINT ck_saves_data CHECK (ISJSON(data) = 1),
    created_at DATETIME2     NOT NULL CONSTRAINT df_saves_created_at DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2     NOT NULL CONSTRAINT df_saves_updated_at DEFAULT SYSUTCDATETIME()
);
