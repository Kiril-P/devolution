-- Contracts mode (spec §10, §7): a game with a studios row plays the contracts rules
-- (app/domain/studio.py); a game without one is a classic game, so every game that
-- exists before this migration stays classic. `state` is the studio as JSON, the same
-- shape as the browser's `Studio` in frontend/src/game/studio.ts.

CREATE TABLE studios (
    game_id    UNIQUEIDENTIFIER NOT NULL CONSTRAINT pk_studios PRIMARY KEY,
    state      NVARCHAR(MAX)    NOT NULL CONSTRAINT ck_studios_state CHECK (ISJSON(state) = 1),
    updated_at DATETIME2        NOT NULL CONSTRAINT df_studios_updated_at DEFAULT SYSUTCDATETIME(),
    CONSTRAINT fk_studios_game FOREIGN KEY (game_id) REFERENCES games(id)
);
