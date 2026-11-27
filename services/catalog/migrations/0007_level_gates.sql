-- Studio levels gate every part of the game (issue #109, playtest 2026-11-27: "locked by
-- level more than locked by date"). Adds `level` to genres, topics, platforms, features
-- and offices, `system_levels` and `level_titles` to the balance, and moves roles,
-- upgrades, app sizes and the XP curve to the new unlock order in
-- frontend/src/game/content.ts. A value that already changed in 0004 is only replaced
-- while it still has the 0004 default, so an editor change is kept. Rows a designer added
-- get level 1. tests/test_seed.py replays 0004 and this file and compares with the fixture.

-- balance
UPDATE definitions
SET data = JSON_MODIFY(data, '$.xp_power', 2.2), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default' AND JSON_VALUE(data, '$.xp_power') = N'1.7';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.system_levels', JSON_QUERY(N'{"rnd":3,"market":4,"devops":5,"sequels":5,"training":6}')), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level_titles', JSON_QUERY(N'["Freelancer","Side Project","Studio","Indie","Agency","Scale-up","Enterprise","Legacy Vendor","Too Big to Fail","Antitrust Case"]')), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.apps.small.level', 2), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default' AND JSON_VALUE(data, '$.apps.small.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.apps.medium.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'balance' AND id = N'default' AND JSON_VALUE(data, '$.apps.medium.level') = N'2';

-- role
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'qa-tester' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'dev-farm' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 7), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'scrum-team' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 8), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'ai-copilot' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 8), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'ai-debugger' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 9), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'agent-swarm' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'quantum-farm' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'alien' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'role' AND id = N'singularity' AND JSON_VALUE(data, '$.level') = N'1';

-- office
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 2), updated_at = SYSUTCDATETIME()
WHERE kind = N'office' AND id = N'garage';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'office' AND id = N'coworking';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 7), updated_at = SYSUTCDATETIME()
WHERE kind = N'office' AND id = N'campus';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'office' AND id = N'orbital';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 1), updated_at = SYSUTCDATETIME()
WHERE kind = N'office' AND JSON_VALUE(data, '$.level') IS NULL;

-- upgrade
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'qa-automation' AND JSON_VALUE(data, '$.level') = N'2';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'qa-speed-1' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 7), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'qa-speed-2' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 9), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'qa-speed-3' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'version-control' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'design-patterns' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.year', 2000), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'unit-tests' AND JSON_VALUE(data, '$.year') = N'2002';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'unit-tests' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.year', 2000), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'reverse-proxy' AND JSON_VALUE(data, '$.year') = N'2004';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'reverse-proxy' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.year', 2000), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'ci-cd' AND JSON_VALUE(data, '$.year') = N'2006';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'ci-cd' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.year', 2000), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'load-balancer' AND JSON_VALUE(data, '$.year') = N'2006';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 7), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'load-balancer' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 8), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'containerization' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'kubernetes' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 9), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'automated-code-review' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'observability' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 2), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'dual-monitors' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 2), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'espresso-machine' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.year', 2000), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'fiber-internet' AND JSON_VALUE(data, '$.year') = N'2005';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'fiber-internet' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'ergonomic-chairs' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'ultrawide' AND JSON_VALUE(data, '$.level') = N'1';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'upgrade' AND id = N'four-day-week' AND JSON_VALUE(data, '$.level') = N'1';

-- genre
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 3), updated_at = SYSUTCDATETIME()
WHERE kind = N'genre' AND id = N'project-manager';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'genre' AND id = N'team-chat';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'genre' AND id = N'social-media';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'genre' AND id = N'dating-app';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'genre' AND id = N'fitness-tracker';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'genre' AND id = N'delivery-app';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 1), updated_at = SYSUTCDATETIME()
WHERE kind = N'genre' AND JSON_VALUE(data, '$.level') IS NULL;

-- topic
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 3), updated_at = SYSUTCDATETIME()
WHERE kind = N'topic' AND id = N'travel';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 3), updated_at = SYSUTCDATETIME()
WHERE kind = N'topic' AND id = N'real-estate';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'topic' AND id = N'healthcare';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'topic' AND id = N'cars';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'topic' AND id = N'esports';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 1), updated_at = SYSUTCDATETIME()
WHERE kind = N'topic' AND JSON_VALUE(data, '$.level') IS NULL;

-- platform
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 3), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'mac';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 3), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'linux';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'console';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'ios';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'android';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'windows-phone';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'smart-tv';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'smartwatch';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 7), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'vr';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 10), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND id = N'ar-glasses';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 1), updated_at = SYSUTCDATETIME()
WHERE kind = N'platform' AND JSON_VALUE(data, '$.level') IS NULL;

-- feature
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 3), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'multiplayer';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'localization';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 4), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'realtime-collab';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'cloud-sync';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'social-login';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'in-app-payments';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'push-notifications';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'gps-maps';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'leaderboards';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 5), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'accessibility';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'two-factor';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'analytics';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'voice-assistant';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 7), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'ar-mode';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 6), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'dark-mode';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 8), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND id = N'ai-assistant';
UPDATE definitions
SET data = JSON_MODIFY(data, '$.level', 1), updated_at = SYSUTCDATETIME()
WHERE kind = N'feature' AND JSON_VALUE(data, '$.level') IS NULL;
