-- Playtest telemetry: one game's events (GET /telemetry/events?game=...) without
-- scanning the whole table.

CREATE INDEX ix_save_events_game ON save_events (game, id);
