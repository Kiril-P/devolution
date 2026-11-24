# DEVOLUTION: Game Design (kickoff draft)

> **Superseded (2026-11-23):** the game is now defined by `docs/spec.md` (revision 2) and `game_design_document.md`. Technical debt, the 3 eras and the CSS-only themes below are no longer the plan. Kept for history until the team deletes it.
>
> **Early context file (see `KICKOFF.md`).** This is the creative direction from the team's first brainstorm, written down so every member and agent builds the same game. Where it conflicts with `docs/spec.md` (the rules the code must follow) or `plan.md` (scope), **those win**. Each such conflict is marked "→ MVP". Expect to delete or rewrite this file once the game is built and `README.md` describes the real product.

## 1. Pitch

**DEVOLUTION** is a browser-based incremental / idle / clicker / management game about the absurd evolution of software engineering, from one programmer typing by hand to an artificial superintelligence.

- **Platform:** browser, desktop-first, responsive.
- **Tone:** humorous, satirical, slightly dystopian, playful.
- **Core fantasy:** start as one programmer writing code by hand. Grow into a software empire that automates everything, replaces human developers with AI, connects human minds and finally creates a superintelligence. It should feel more powerful and more ridiculous the further you get.
- **Inspirations:** Cookie Clicker, Universal Paperclips, modern satisfying incremental games. (Inspiration only: the mechanics are genre-standard, and the names, art and text are ours.)
- **Goal for the product:** a professor opens a polished little game, watches code production speed up, unlocks AI automation, and then sees the team demo two services, two databases, automated deploys, tests, monitoring and resilience. **Working, deployed, tested and monitored beats ambitious and unfinished.**

## 2. Core loop

1. Click **WRITE CODE**.
2. Earn lines of code (LOC).
3. Spend LOC on upgrades.
4. Produce faster.
5. Unlock automation and passive production.
6. Manage technical debt.
7. Reach new technological eras.
8. Repeat, with production growing exponentially.

There should always be something meaningful to buy or unlock next.

## 3. Mechanics

### Lines of Code (LOC): the only currency
Earned by clicking or automatically, and spent on upgrades. The UI prominently shows: current LOC, LOC/second, LOC/click, current era, technical debt, available upgrades and owned upgrades. Big numbers are compact: `1.2K, 3.5M, 8.7B`.

### Manual coding
The game starts with a **WRITE CODE** button. One click = 1 LOC at first. Upgrades raise LOC per click, and debt lowers how much of it you actually get. The button must *feel* good: a small press animation, a "+N" popping up, the counter reacting at once. No animation should get in the way of play.
→ MVP: clicks are batched and sent about every 2 s (spec §4, §8).

### Passive production
Generators add LOC/second: Intern → Junior Developer → Senior Developer → Outsourced Team → CI/CD Automation → AI Coding Assistant → Autonomous Coding Agent. Production keeps going with the browser closed.
→ MVP: the server works out what you earned while away from a timestamp (rate × elapsed, capped at 8 h). There's no background worker and no polling every second (spec §4).

### Upgrades
Defined in the catalog database and editable in an Upgrade Editor page. They come as repeatable generators (price grows: `ceil(base_cost × growth^owned)`) and one-time boosts. The server checks every purchase, and the browser never decides prices or what you own.
→ MVP: an upgrade's only unlock condition is its required era (spec §4–5).

### Technical debt: the signature mechanic
Shipping fast creates debt, and debt makes everything slower. Refactoring, tests, CI, code review and AI code analysis pay it back. It must be understandable at a glance and must never soft-lock the player.
→ MVP: debt is a fixed number of points per owned upgrade (negative for clean-up upgrades). `efficiency = max(25 %, 100 / (100 + debt))`. Debt doesn't grow over time, which keeps offline progress exact (plan §2 #2, decisions ADR-3).

## 4. Eras

Eras are reached through total LOC ever earned (spec §4: 0 / 10K / 1M). → MVP: only eras 1–3, and each era's look is a **CSS theme only**: no image assets, no 3D, no art pipeline.

### Era 1: The Basement
A lone programmer with primitive tools. **Look:** an old computer, a CRT monitor, a dark room, retro terminal style (green/amber on black, monospace, scanlines), a simple desk. **Upgrades:** Better Keyboard, Coffee, Faster Computer, First Intern. **Focus:** manual clicking and the first passive generator.

### Era 2: The Startup
A growing software company. **Look:** several desks, a small office, more screens, a growing team (brighter, "startup pastel", sticky notes). **Upgrades:** Junior Developer, Senior Developer, Development Team, Automated Testing, Version Control. **Focus:** passive production overtakes clicking.

### Era 3: The AI Revolution
Software development gets automated. **Look:** futuristic servers, AI interfaces, neon accents, automation dashboards. **Upgrades:** AI Coding Assistant, Automated Code Review, Autonomous Agent, AI Development Team. **Focus:** ever-bigger production multipliers.

### Future eras: NOT in the MVP (good material for "next sprint" at the review)
- **Era 4, The Hive Mind:** programmers connect their minds into shared computing networks.
- **Era 5, Artificial Superintelligence:** AI systems keep improving themselves.
- **Era 6, The Singularity:** computing itself becomes an absurd, cosmic-scale operation.

## 5. Seed upgrade ideas (for `0002_seed_upgrades.sql`)

A starting point for the catalog owner (WS C). Balance by playtesting. Each era needs at least one debt-reducing upgrade.

| Era | id | Name | Kind | Effect idea | Debt |
|---|---|---|---|---|---|
| 1 | `better-keyboard` | Better Keyboard | one-time | +1 LOC/click | 0 |
| 1 | `coffee` | Coffee | repeatable | +0.5 LOC/click | +1 |
| 1 | `intern` | Unpaid Intern | repeatable | +0.5 LOC/s | +1 |
| 1 | `faster-computer` | Faster Computer | one-time | ×1.5 production | 0 |
| 1 | `refactoring` | Weekend Refactor | repeatable | none | −5 |
| 2 | `junior-dev` | Junior Developer | repeatable | +5 LOC/s | +3 |
| 2 | `senior-dev` | Senior Developer | repeatable | +25 LOC/s | +1 |
| 2 | `version-control` | Version Control | one-time | ×1.5 production | −10 |
| 2 | `automated-testing` | Automated Testing | one-time | none | −25 |
| 3 | `ai-assistant` | AI Coding Assistant | repeatable | +200 LOC/s | +5 |
| 3 | `autonomous-agent` | Autonomous Agent | repeatable | +1 500 LOC/s | +10 |
| 3 | `ai-code-review` | Automated Code Review | one-time | ×2 production | −40 |

Description tone: short and dry. "Writes code. Mostly comments." / "Ships on Fridays." / "Approves its own pull requests."

## 6. Visual design and layout

**Direction:** a polished mix of retro computing, clean modern incremental-game UI, a subtle pixel-art feel, smooth counters, clearly different eras, and humorous text. It should feel playful, tactile and satisfying, never like a generic university CRUD dashboard. Keep the UI simple.

**Desktop layout** (stacks vertically on narrow screens):

| Left: Coding | Center: Production | Right: Upgrade Shop |
|---|---|---|
| Computer/desk art (ASCII/emoji/CSS), the **WRITE CODE** button, current era, short joke status messages | LOC, LOC/s, technical debt, efficiency, progress bar to the next era, stats | Available upgrades with price, effect and owned count; buy buttons; a clear "Catalog offline" state |

The **Upgrade Editor** is a separate page/tab (spec §5, needs the admin key).

## 7. Explicitly out of scope
Multiplayer, matchmaking, accounts/auth providers, payments, a big prestige tree, eras 4–6, sound, LLM features, polling the backend every second, browser storage as the source of truth (only the game id lives in `localStorage`).
