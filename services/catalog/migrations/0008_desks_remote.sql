-- Desks and remote seats per office; QA Tester and AI Debugger stop being hires (#111,
-- docs/game-design-v3.md §3). Hand-written, not generated: each statement only touches
-- the keys this change owns (JSON_MODIFY), so it composes with other seed migrations that
-- change the same rows (an office's cost, other balance numbers) in either order.
-- JSON_MODIFY with NULL removes a key. scripts/gen_seed.py replays the UPDATEs and the
-- DELETE with the function named below, and tests/test_seed.py checks that 0004 and every
-- later seed migration end at tests/fixtures/content.json.
-- replay: desks_remote

-- Offices: the headcount `cap` becomes `desks` (in person) + `remote` (from home).
UPDATE definitions
SET data = JSON_MODIFY(JSON_MODIFY(JSON_MODIFY(data, '$.cap', NULL), '$.desks', v.desks), '$.remote', v.remote),
    updated_at = SYSUTCDATETIME()
FROM definitions
JOIN (VALUES
    (N'basement', 0, 3),
    (N'garage', 4, 8),
    (N'coworking', 10, 30),
    (N'campus', 24, 120),
    (N'orbital', 60, 100000)
) AS v (id, desks, remote) ON definitions.id = v.id
WHERE definitions.kind = N'office';

-- An office someone added in the editor keeps its old cap as remote seats, with no desks.
UPDATE definitions
SET data = JSON_MODIFY(JSON_MODIFY(JSON_MODIFY(data, '$.desks', 0), '$.remote', CAST(JSON_VALUE(data, '$.cap') AS INT)), '$.cap', NULL),
    updated_at = SYSUTCDATETIME()
WHERE kind = N'office' AND JSON_VALUE(data, '$.cap') IS NOT NULL;

-- Balance: people without a desk write at half speed; QA Testers are gone.
UPDATE definitions
SET data = JSON_MODIFY(JSON_MODIFY(data, '$.qa_tester_speedup', NULL), '$.remote_output', 0.5),
    updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default';

-- QA Tester and AI Debugger wrote no code and never showed in the room. Saves that still
-- have them keep them as staff in a deleted role (no salary, no output, can be let go).
DELETE FROM definitions WHERE kind = N'role' AND id IN (N'qa-tester', N'ai-debugger');

UPDATE definitions
SET data = JSON_MODIFY(data, '$.description', N'The team fixes bugs in the background.'),
    updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'qa-automation';

-- The AI Debugger comes back as R&D: automatic bug fixes 60% faster.
IF NOT EXISTS (SELECT 1 FROM definitions WHERE kind = N'upgrade' AND id = N'ai-debugger')
    INSERT INTO definitions (kind, id, data, display_order) VALUES (N'upgrade', N'ai-debugger', N'{"description":"Reads the stack trace so you don''t have to. Automatic bug fixes 60% faster.","order":14,"year":2023,"level":1,"requires":"qa-automation","role_count":null,"target":null,"prop":null,"id":"ai-debugger","name":"AI Debugger","category":"rnd","cost":500000,"effect":"autofix_mult","value":0.4}', 14);
