# DEVOLUTION: Plan, Scope Cuts and Work Split

> **Early context file (see `KICKOFF.md`)**, a draft written on 2026-11-18. The team confirms or changes it at the next Sprint Planning, and it will most likely be deleted later.
> Source of truth for requirements: `Group_Assignment.pdf` and `a2-azure-deployment-guide.pdf` (both at the repo root; the group section at the end of the guide). Where this file disagrees with them, they win.

## 1. Where we really are

- **Hand-in is 1 December 2026**, as posted on Blackboard (`TODO(Kiril)`: who posted it and when, and the new Sprint Review dates). `Group_Assignment.pdf` still says 24 Nov. *Update 23 Nov: this plan was first written assuming a 24 Nov hand-in; the real deadline is later, so the timeline in §5 is re-planned at the next Sprint Planning.*
- Sprint 0 (4–10 Nov) asked for a repo, a backlog, a Definition of Done and a `docker compose up` skeleton. None of it existed until today.
- Sprint 1 (11–18 Nov) asked for the skeleton deployed to Azure by the pipeline, plus the first feature end to end. That is not done either.
- We **do not invent** Sprint 0 and Sprint 1 meetings that didn't happen. `sprint-0.md` and `sprint-1.md` record what really happened, the late start included, plus a retro agreement about it. An honest late start costs less than a made-up one that the git history disproves.

**What this means:** every day from here has one deliverable, and the deployed pipeline comes before anything fun.

## 2. Harsh review of the original handoff

What was good: the theme is fun, the two-service split (game state vs. upgrade catalog) is natural, putting the backend in charge of state is right, and computing idle progress from a timestamp is right.

What was wrong or risky, and what we do instead:

| # | Problem in the handoff | Decision |
|---|---|---|
| 1 | Scope fit for a 3-week project, on a late start. | MVP = the spec rev 2 core loop: 5 stages, 11 tiers, about 16 seeded upgrades, one game screen, one editor page. Night Shift sprite art with placeholder boxes first (ADR-6), never ahead of the pipeline. Sound is in (synthesised in the browser, no audio files, mute toggle; added by #38). No contracts or apps, no prestige, no achievements. |
| 2 | **Technical debt that piles up over time while you play** makes the production rate change over time. Offline progress then needs an integral, which is hard to test and full of off-by-one bugs. | **Debt is worked out from what you own, not from time.** Each upgrade adds or removes a fixed number of debt points. The production rate stays the same between two actions, so `offline LOC = rate × seconds` is exact. It's still the same idea: "shipping fast creates debt, refactoring pays it back". **→ superseded by spec rev 2 / ADR-3 and ADR-6.** |
| 3 | One POST for every click. A fast clicker sends 10+ requests a second. That floods the logs (the assignment says to keep log volume low) and the SLO numbers. | The browser **groups clicks** and sends `POST /games/{id}/code {clicks:n}` about every 2 s, and also before a purchase or when the tab closes. The server caps `n` per request. |
| 4 | A public CRUD editor for the game's economy. Anyone with the URL can delete every upgrade in the middle of the demo. | Write requests (POST/PUT/DELETE) to the catalog need an `X-Admin-Key` header. The key is a GitHub secret passed to the container as an environment variable, and the person using the editor types it in. It is never built into the UI. The assignment allows this as a "simple mechanism". |
| 5 | SQLAlchemy + Alembic + pyodbc. pyodbc needs the Microsoft ODBC driver installed in the image, which makes the Dockerfile bigger and slower and can break. | **pymssql** (comes as a ready wheel, no ODBC driver), **plain SQL**, and a migration runner of about 40 lines that applies numbered `.sql` files and tracks them in `schema_migrations`. Fewer moving parts, and anyone can explain it at the review. |
| 6 | `GET /games/{id}/stats` as a separate endpoint. | Cut. The game state response already includes the derived stats. |
| 7 | "Unlock conditions" were left open-ended. | An unlock condition is **only** `required_era`. Eras come from `total_loc_earned` crossing fixed thresholds. **→ superseded by spec rev 2 / ADR-3 and ADR-6.** |
| 8 | Many numeric precision worries. | Store LOC as SQL `FLOAT` (64-bit). Whole numbers are exact up to about 9×10^15, far beyond what the MVP reaches. Prices are `ceil`'d. That is simple and documented. |
| 9 | "Service principal" in the handoff. | The group guide says the identity `sdd-<class>-g<N>-github` **already exists**. We only add the **federated credential** (OIDC) and the GitHub secrets. We don't create a service principal or a resource group, and we don't assign roles. |
| 10 | Each era having its own visual theme was a large art task. | Eras are **CSS themes only** (palette, font, ASCII/emoji desk art). There are no image assets. **→ superseded by spec rev 2 / ADR-3 and ADR-6.** |
| 11 | The handoff barely covers what happens when a catalog upgrade is changed or deleted after players bought it. | **Snapshot policy** (spec §4): progression keeps a copy of each owned upgrade's effects. Catalog edits only affect purchases made after the edit. A deleted upgrade leaves the shop, but players who own it keep its effect. |
| 12 | Branch protection on a **private repo of a personal account** needs GitHub Pro. | Check right after the repo is created. If it isn't enforced, either make the repo public (there are no secrets in it) or turn on Pro through the Student Developer Pack. "No direct pushes to main" is graded. |
| 13 | It listed everything and ranked nothing. | We rank by what the grade depends on: **pipeline + deploy (35%)** comes before game polish. If time runs out, the game ends at era 2 and the pipeline still ships. **→ superseded by spec rev 2 / ADR-3 and ADR-6.** |

## 3. MVP scope (the product)

> **Updated 2026-11-23** (spec rev 2, ADR-3, ADR-6). The rules are in `docs/spec.md`; this list is the scope.

**In (Release 1, the core loop):**
- Start a new game. Its id is kept in `localStorage`; the server stores the real state.
- Write code by clicking (clicks sent in groups); LoC and cash counters that animate in the browser between syncs.
- Billing (LoC → cash), 11 staff tiers with hire prices and wages, lay-offs, quiet quitting at $0.
- 5 stages (Basement → Garage → Coworking Space → Tech Campus → Orbital HQ) with the supervision mechanic: remote 50% until the stage that gives the tier a desk, then 100%.
- One-time upgrades bought with LoC (click, billing, wages, remote efficiency, tier output).
- Offline progress (capped at 8 h), exact, including payroll running out while away.
- Night Shift pixel-art scene that grows with the stages (placeholders first, art as it's ready).
- Sound: effects and a lo-fi loop per stage, synthesised with Web Audio (no audio files), muted with one toggle. Frontend only; no service or CI work.
- Editor page: tiers and upgrades CRUD, stage costs (needs the admin key).
- Partial failure: if catalog is down, coding, billing and wages still work and buying says "Catalog offline". If progression is down, the game shows "Servers are waking up / offline" and the editor still works.

**Out until Release 1 is deployed and documented:** contracts and app launches (Release 2), The Big Exit and Angel Investor Shares (Release 3), tier special effects, achievements, leaderboards, accounts, an LLM, i18n.

**Nice to have, only once the full MVP is deployed and documented:** a smoke test against the live URL in CD (credited), release tags `v0.x` (credited), Bicep (credited), a canary using revisions (credited), confetti when a new stage is reached.

## 4. Work split

The work is split into **workstreams**, not people, because the team size (3–7) isn't confirmed yet. Assign people to them at planning. Each workstream owns its folders, so PRs rarely touch the same files.

| WS | Workstream | Owns | Critical path? |
|---|---|---|---|
| **A** | Azure + CD | `infrastructure/azure/`, `.github/workflows/cd.yml`, README "Azure setup" | **Yes, start today.** Ideally the member whose A2 deploy already works. |
| **B** | Progression service | `services/progression/` | Yes (game loop) |
| **C** | Catalog service + shared service template | `services/catalog/`, `docker-compose.yml` | **Yes, first.** C builds the template (health, logging, migrations runner, Dockerfile) and B copies it. |
| **D** | Frontend: game screen | `frontend/src/game/`, `frontend/` setup | Yes |
| **E** | Frontend: editor, stages, failure UX | `frontend/src/editor/`, `frontend/src/theme/` | No |
| **F** | CI, monitoring, SLO | `.github/workflows/ci.yml`, `monitoring/` | CI is critical, monitoring is not |
| **G** | Scrum, docs, review | `docs/`, `AI_USAGE.md`, GitHub Project | Ongoing |

**How to merge workstreams by team size**
- **3 people:** (A+F), (C+B), (D+E+G)
- **4 people:** (A+F), B, (C+G), (D+E)
- **5 people:** A, B, C, (D+E), (F+G)
- **6 people:** A, B, C, D, E, (F+G)
- **7 people:** one each

Everyone presents a part at the review (§8) and must be able to explain it. **Don't let an agent write something you can't defend in Q&A.**

## 5. Day-by-day timeline

> **Historical:** the dates below were the targets for the old 24 Nov deadline. Hand-in is now 1 December; the revised code freeze, rehearsal and `submission` tag dates are confirmed at Sprint Planning (`TODO(team)`). The order of work still holds (pipeline first).

| Day | Goal by end of day | Owners |
|---|---|---|
| **Wed 18** | Repo created, everyone invited, branch protection on, roles for Sprint 2 picked, issues assigned. A: Azure access confirmed (`az login --tenant …`, resource group visible). C: template service with `/health` running in compose. | All, A, C |
| **Thu 19** (S30) | Sprint 1 Review/Retro + Sprint 2 Planning **in class**: write `sprint-1.md` and the Sprint 2 section. Both services + UI skeleton run in `docker compose up`. CI green on PRs. A: Azure resources provisioned by script. | All |
| **Fri 20** | **Hello World deployed by the pipeline**: both `/health` return 200 on Azure, the UI is on Static Web Apps, CD health check is green. **This is the milestone everything else depends on.** | A, F |
| **Sat 21** | Catalog CRUD + seed deployed. Progression: create game, code, view state deployed. | B, C, D |
| **Sun 22** | Purchase across services, offline progress, debt, eras deployed. Editor page deployed. | B, D, E |
| **Mon 23** | Monitoring queries + dashboard + SLO. Partial-failure demo checked on Azure. Coverage ≥70% per service. Docs: decisions, data model, README diagram. | F, G, all |
| **Tue 24** | **Code freeze at 18:00.** Rehearse the review. Fill in AI_USAGE. Tag `submission` on main before 23:59. Each member submits their contribution statement **individually on Blackboard**. | All |

## 6. Azure group project configuration

- [x] Class/group: `3a` / `1`; prefix `sdd-3a-g1`; resource group `rg-sdd-3a-g1`; Azure region `westeurope`.
- [ ] Every member has accepted the Microsoft Invitations email from IE and can run `az login --tenant 5ca2bc70-353c-4d1f-b7d7-7f2b2259df68`.
- [x] Managed identity `sdd-3a-g1-github` exists. Client ID: `c850b643-115b-41c9-bcdf-8383b47c8c82`. It is used by CD through GitHub OIDC; no client secret is stored.
- [ ] The `main` branch OIDC credentials are present and verified by a successful `azure/login` run; the provisioning script checks both the name and numeric-ID subjects.
- [ ] Full names and GitHub usernames of all members (README + collaborator invites).
- [ ] Who has the `GRADING_RUBRIC.md` the assignment mentions? Add it to `docs/` if we can share it.

## 7. Team setup: current state (2026-11-18)

- **Repo:** https://github.com/Kiril-P/devolution (private). Teammates must be invited. The owner runs `gh api -X PUT repos/Kiril-P/devolution/collaborators/<github-username> -f permission=push` (or uses Settings → Collaborators), and each invitee accepts the email.
- **Branch protection on `main`:** PR required, **1 approval**, stale approvals dismissed, no force-push or delete, and it **applies to admins**, so nobody can merge their own PR. *Exception, recorded honestly:* this kickoff-context PR was merged by the repo owner before any teammate had joined, by briefly relaxing admin enforcement and turning it back on straight after.
- **Required status checks:** none yet. Once `ci.yml` exists (#16), add its job names under Settings → Branches → `main`.
- **Backlog:** issues #1–#20 with labels `ws-A`…`ws-G` and the milestone "Sprint 2 (19–24 Nov)". **The GitHub Project board doesn't exist yet** (#19). Create it in the web UI, or with `gh auth refresh -s project` and then `gh project create`, and add every issue to it.
- **Local agent pointers:** keep tool-specific pointer files untracked (`*.local.md` is gitignored). `AGENTS.md` is the shared instruction file.
