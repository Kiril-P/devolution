-- Balancing telemetry (#126): events worked out by app/domain/telemetry.py from each save
-- progression accepts (and one per rejected save). Never a save id: `game` is the first
-- 12 hex digits of sha256(save id), so a row can't be used to load or overwrite a game.

CREATE TABLE save_events (
    id    BIGINT IDENTITY(1, 1) NOT NULL CONSTRAINT pk_save_events PRIMARY KEY,
    game  CHAR(12)      NOT NULL,
    type  NVARCHAR(30)  NOT NULL,
    at    DATETIME2     NOT NULL CONSTRAINT df_save_events_at DEFAULT SYSUTCDATETIME(),
    -- In-game day and studio level when it happened.
    day   FLOAT         NOT NULL,
    level INT           NOT NULL,
    data  NVARCHAR(MAX) NOT NULL CONSTRAINT ck_save_events_data CHECK (ISJSON(data) = 1)
);

CREATE INDEX ix_save_events_type_at ON save_events (type, at);
