-- Default balance (spec §4.8). Same numbers and text as frontend/src/game/defaults.ts,
-- which the local engine uses until the services run. Change balance through the API
-- (or a new migration), not by editing this file once it is merged.

INSERT INTO stages (number, name, description, cost) VALUES
    (1, N'The Basement',    N'Mum''s basement. The Wi-Fi reaches, mostly.',            0),
    (2, N'The Garage',      N'Knock through the wall. Smells like oil and ambition.', 500),
    (3, N'Coworking Space', N'Hot desks, cold brew, nobody talks.',                   6000),
    (4, N'Tech Campus',     N'A slide nobody uses. Badges for every door.',           250000),
    (5, N'Orbital HQ',      N'Low orbit, high rent. The cat came too.',               50000000);

INSERT INTO tiers (id, name, description, display_order, unlock_stage, home_stage,
                   base_cost, cost_growth, lps, wage, global_mult, max_quantity) VALUES
    (N'intern',       N'Unpaid Intern',          N'Writes code. Mostly comments.',               1, 1, 2, 15,       1.15, 1,      0,      1, NULL),
    (N'junior-dev',   N'Junior Developer',       N'Copies from forums. Breaks prod on Fridays.', 2, 2, 3, 120,      1.15, 10,     3.5,    1, NULL),
    (N'dev-farm',     N'Outsourced Dev Farm',    N'Twelve time zones. One status update.',       3, 3, 4, 1300,     1.15, 60,     21,     1, NULL),
    (N'senior-10x',   N'Senior 10x Engineer',    N'Rewrites everything in a weekend.',           4, 3, 4, 14000,    1.15, 260,    91,     1, NULL),
    (N'scrum-team',   N'Agile Scrum Team',       N'Ships a burndown chart every sprint.',        5, 3, 4, 150000,   1.15, 1400,   490,    1, NULL),
    (N'ai-copilot',   N'AI Coding Copilot',      N'Approves its own pull requests.',             6, 4, 4, 1600000,  1.15, 7800,   0,      1, NULL),
    (N'agent-swarm',  N'Autonomous Agent Swarm', N'They held a standup without you.',            7, 4, 5, 20000000, 1.15, 44000,  15400,  1, NULL),
    (N'quantum-farm', N'Quantum Server Farm',    N'Every bug, in every state, at once.',         8, 4, 5, 330000000, 1.15, 260000, 91000, 1, NULL),
    (N'alien',        N'Alien Freelancer',       N'Bills in a currency you can''t spell.',       9, 5, 5, 5.1E9,    1.15, 1.6E6,  560000, 1, NULL),
    (N'singularity',  N'Singularity Core',       N'Has read your code. Has notes.',             10, 5, 5, 7.5E10,   1.15, 1.0E7,  3.5E6,  1, NULL),
    (N'mike',         N'Mike',                   N'Mike.',                                      11, 5, 5, 1.0E12,   1.15, 6.5E7,  1,      2, 1);

-- display_order steps by 10, so a designer can slot a new upgrade in between.
INSERT INTO upgrades (id, name, description, category, required_stage, cost_loc,
                      effect, target_tier, value, display_order) VALUES
    (N'mech-keyboard',    N'Mechanical Keyboard', N'Louder. Not faster. A bit faster.',      N'hardware',   1, 50,      N'click_add',    NULL,          1,    10),
    (N'invoice-template', N'Invoice Template',    N'Now with a logo.',                       N'management', 1, 200,     N'billing_mult', NULL,          1.5,  20),
    (N'second-monitor',   N'Second Monitor',      N'One for code, one for doubt.',           N'hardware',   2, 2000,    N'click_mult',   NULL,          2,    30),
    (N'slack-huddles',    N'Slack Huddles',       N'Remote staff now feel watched.',         N'management', 2, 3000,    N'remote_add',   NULL,          0.15, 40),
    (N'stack-overflow',   N'Stack Overflow Tab',  N'Juniors copy faster.',                   N'tech',       2, 5000,    N'tier_mult',    N'junior-dev', 2,    50),
    (N'standing-desk',    N'Standing Desk',       N'You stand. Briefly.',                    N'hardware',   3, 25000,   N'click_mult',   NULL,          2,    60),
    (N'payroll-software', N'Payroll Software',    N'Finds rounding errors. In your favour.', N'management', 3, 40000,   N'wage_mult',    NULL,          0.9,  70),
    (N'zoom-license',     N'Zoom Pro Licence',    N'Cameras on. Spirits off.',               N'management', 3, 60000,   N'remote_add',   NULL,          0.15, 80),
    (N'ci-pipeline',      N'CI Pipeline',         N'Red, then green, then red.',             N'tech',       3, 100000,  N'tier_mult',    NULL,          1.5,  90),
    (N'hourly-rates',     N'Hourly Rates',        N'Every meeting is billable now.',         N'management', 4, 1000000, N'billing_mult', NULL,          2,    100),
    (N'kubernetes',       N'Kubernetes',          N'Nobody knows how it works. It works.',   N'tech',       4, 2500000, N'tier_mult',    NULL,          2,    110),
    (N'four-day-week',    N'Four-Day Week',       N'Same pay, one less day of guilt.',       N'management', 5, 1E9,     N'wage_mult',    NULL,          0.8,  120);
