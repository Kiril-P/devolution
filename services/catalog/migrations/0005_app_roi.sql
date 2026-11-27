-- Apps earn more per line of code (playtest 2026-11-27: "contracts are way better").
-- App ROI goes from 0.8 / 1.0 / 1.3 to 1.3 / 1.6 / 1.9 for small / medium / large, the
-- same numbers as frontend/src/game/content.ts. Each value only changes while it still has
-- the old default, so a value a designer already changed in the editor is kept.

UPDATE definitions
SET data = JSON_MODIFY(data, '$.apps.small.roi', 1.3), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default' AND JSON_VALUE(data, '$.apps.small.roi') = N'0.8';

UPDATE definitions
SET data = JSON_MODIFY(data, '$.apps.medium.roi', 1.6), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default' AND JSON_VALUE(data, '$.apps.medium.roi') = N'1';

UPDATE definitions
SET data = JSON_MODIFY(data, '$.apps.large.roi', 1.9), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default' AND JSON_VALUE(data, '$.apps.large.roi') = N'1.3';
