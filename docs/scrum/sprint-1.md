# Sprint 1 (19–26 Nov 2026)

> Write down only what really happened. Leave `TODO(team)` where information is missing. Never invent meetings, attendees or outcomes.
> Facts below come from git history, issues, pull requests and the [GitHub Project](https://github.com/users/Kiril-P/projects/4) (milestone "Sprint 1 (19–26 Nov)"). Dates and times are in UTC, as GitHub shows them. The roles (one PO and one SM per sprint, as the team set them for the three sprints on 1 Dec) and the review feedback were confirmed by the team on 1 Dec.

## Why there are three sprints (team decision, 1 Dec)

The assignment plans Sprint 0 (4–10 Nov), Sprint 1 (11–18 Nov) and Sprint 2 (19–24 Nov), with the review on 25–26 Nov. Our repository only started on 18 Nov, and the hand-in moved from 24 Nov to 1 Dec ([the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §1, updated 23 Nov). Until 1 Dec our records kept the assignment's numbering, which gave four files: a Sprint 1 in which no work happened, a Sprint 2 whose work finished after its end date, and an extra "Sprint 3" for the added week.

On 1 Dec the team decided in its WhatsApp group to number the sprints by what actually happened: skipping the planned dates of Sprint 1 doesn't make the first working sprint "Sprint 2". So:

| Sprint | Dates | What it was |
|---|---|---|
| [Sprint 0](sprint-0.md) | 18 Nov (planned 4–10 Nov) | Kickoff: idea, roles, repository, backlog, Definition of Done |
| Sprint 1 (this file) | 19–26 Nov | Pipeline and the first game (the clicker) on Azure; review: the team tested it and chose the studio tycoon |
| [Sprint 2](sprint-2.md) | 27 Nov – 1 Dec | The studio tycoon (design v3), playtest fixes, credited extras and hand-in docs |

The old Sprint 1 and Sprint 2 records are merged into this file, and the old Sprint 3 became Sprint 2. The boundary is 26/27 Nov because that is where the work changed: the clicker was finished and reviewed by 26 Nov, and design v3 reached `main` on 27 Nov. The GitHub milestones were renamed and re-sorted to match: issues closed by 26 Nov are in "Sprint 1 (19–26 Nov)", the rest in "Sprint 2 (27 Nov–1 Dec)".

**Assignment goal for this sprint:** skeleton deployed to Azure by the pipeline, then the first core feature end to end; MVP, monitoring and documentation

| Role | Member |
|---|---|
| Product Owner | Rodrigo |
| Scrum Master | Georgy |
| Developers | Kiril, Nico, Declan, Will |

## Sprint Planning
- **Date / attendees:** no separate meeting. The work was planned at the in-person kickoff on 18 Nov with everybody (`sprint-0.md`) and written into [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) the same day. After that, planning happened in the team's WhatsApp group (discussion and votes), and tasks were assigned on the GitHub Project board.
- **Sprint Goal:** from [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §5: "Hello World deployed by the pipeline" (both `/health` 200 on Azure, the UI on Static Web Apps, CD green) by 20 Nov, "the milestone everything else depends on"; then the MVP core loop, monitoring and docs, with pipeline work before features.
- **Items selected:** the 21 issues in the milestone. Issues [#1](https://github.com/Kiril-P/devolution/issues/1)–[#18](https://github.com/Kiril-P/devolution/issues/18) were put in it when the backlog was created on 18 Nov; [#26](https://github.com/Kiril-P/devolution/issues/26) (23 Nov), [#30](https://github.com/Kiril-P/devolution/issues/30) and [#37](https://github.com/Kiril-P/devolution/issues/37) (24 Nov) were added during the sprint. On 26 Nov, after the clicker was deployed, the team added the contracts work and two small features ([#64](https://github.com/Kiril-P/devolution/issues/64), [#65](https://github.com/Kiril-P/devolution/issues/65), [#74](https://github.com/Kiril-P/devolution/issues/74)–[#76](https://github.com/Kiril-P/devolution/issues/76), [#78](https://github.com/Kiril-P/devolution/issues/78), [#83](https://github.com/Kiril-P/devolution/issues/83), [#84](https://github.com/Kiril-P/devolution/issues/84)).

| WS | Items |
|---|---|
| A Azure + CD | [#1](https://github.com/Kiril-P/devolution/issues/1), [#2](https://github.com/Kiril-P/devolution/issues/2), [#3](https://github.com/Kiril-P/devolution/issues/3) |
| B Progression | [#7](https://github.com/Kiril-P/devolution/issues/7), [#8](https://github.com/Kiril-P/devolution/issues/8), [#9](https://github.com/Kiril-P/devolution/issues/9), [#10](https://github.com/Kiril-P/devolution/issues/10), [#74](https://github.com/Kiril-P/devolution/issues/74), [#75](https://github.com/Kiril-P/devolution/issues/75), [#83](https://github.com/Kiril-P/devolution/issues/83), [#84](https://github.com/Kiril-P/devolution/issues/84) |
| C Catalog | [#4](https://github.com/Kiril-P/devolution/issues/4), [#5](https://github.com/Kiril-P/devolution/issues/5), [#6](https://github.com/Kiril-P/devolution/issues/6) |
| D Game screen | [#11](https://github.com/Kiril-P/devolution/issues/11), [#12](https://github.com/Kiril-P/devolution/issues/12), [#13](https://github.com/Kiril-P/devolution/issues/13), [#37](https://github.com/Kiril-P/devolution/issues/37), [#64](https://github.com/Kiril-P/devolution/issues/64), [#65](https://github.com/Kiril-P/devolution/issues/65) |
| E Editor and scene | [#14](https://github.com/Kiril-P/devolution/issues/14), [#15](https://github.com/Kiril-P/devolution/issues/15), [#26](https://github.com/Kiril-P/devolution/issues/26), [#76](https://github.com/Kiril-P/devolution/issues/76), [#78](https://github.com/Kiril-P/devolution/issues/78) |
| F CI and monitoring | [#16](https://github.com/Kiril-P/devolution/issues/16), [#17](https://github.com/Kiril-P/devolution/issues/17), [#18](https://github.com/Kiril-P/devolution/issues/18) |
| G Docs | [#30](https://github.com/Kiril-P/devolution/issues/30) |

## Sprint Review
- **Date / attendees:** held in the team's WhatsApp group (discussion and votes), after the team tested the clicker game together. Probably 26 Nov: the clicker was complete on `main` that morning ([#57](https://github.com/Kiril-P/devolution/issues/57), 11:59), Kiril's v3 design work is logged in `AI_USAGE.md` on 26 Nov, and the design reached `main` on 27 Nov. Who took part wasn't written down.
- **Done:**

| Issue | PR | Merged |
|---|---|---|
| Definition of Done and Sprint 0 record | [#22](https://github.com/Kiril-P/devolution/issues/22) | 22 Nov |
| Azure resources provisioned once with `infrastructure/azure/provision.sh` (recorded by Nicolas in `AI_USAGE.md`) | — | 23 Nov |
| [#30](https://github.com/Kiril-P/devolution/issues/30) spec v2 for the core loop | [#31](https://github.com/Kiril-P/devolution/issues/31) | 24 Nov |
| [#4](https://github.com/Kiril-P/devolution/issues/4), [#7](https://github.com/Kiril-P/devolution/issues/7) service template and progression skeleton | [#32](https://github.com/Kiril-P/devolution/issues/32) | 24 Nov |
| [#1](https://github.com/Kiril-P/devolution/issues/1), [#2](https://github.com/Kiril-P/devolution/issues/2), [#3](https://github.com/Kiril-P/devolution/issues/3), [#16](https://github.com/Kiril-P/devolution/issues/16) CI, CD and the first deploy to Azure | [#23](https://github.com/Kiril-P/devolution/issues/23), [#42](https://github.com/Kiril-P/devolution/issues/42), [#54](https://github.com/Kiril-P/devolution/issues/54), [#57](https://github.com/Kiril-P/devolution/issues/57) | 25–26 Nov |
| [#5](https://github.com/Kiril-P/devolution/issues/5) docker-compose | [#33](https://github.com/Kiril-P/devolution/issues/33), [#41](https://github.com/Kiril-P/devolution/issues/41), [#34](https://github.com/Kiril-P/devolution/issues/34) | 25 Nov |
| [#6](https://github.com/Kiril-P/devolution/issues/6) catalog CRUD | [#43](https://github.com/Kiril-P/devolution/issues/43) | 26 Nov |
| [#8](https://github.com/Kiril-P/devolution/issues/8) economy rules | [#49](https://github.com/Kiril-P/devolution/issues/49), [#55](https://github.com/Kiril-P/devolution/issues/55) | 25 Nov |
| [#9](https://github.com/Kiril-P/devolution/issues/9) first core feature end to end (create a game, write code) | [#50](https://github.com/Kiril-P/devolution/issues/50) | 25 Nov |
| [#10](https://github.com/Kiril-P/devolution/issues/10) purchases through the catalog | [#51](https://github.com/Kiril-P/devolution/issues/51), [#56](https://github.com/Kiril-P/devolution/issues/56) | 25 Nov |
| [#11](https://github.com/Kiril-P/devolution/issues/11) frontend skeleton | [#34](https://github.com/Kiril-P/devolution/issues/34) | 25 Nov |
| [#12](https://github.com/Kiril-P/devolution/issues/12) game screen | [#35](https://github.com/Kiril-P/devolution/issues/35), [#39](https://github.com/Kiril-P/devolution/issues/39) | 25 Nov |
| [#13](https://github.com/Kiril-P/devolution/issues/13) | [#44](https://github.com/Kiril-P/devolution/issues/44) | 25 Nov |
| [#14](https://github.com/Kiril-P/devolution/issues/14) catalog editor | [#47](https://github.com/Kiril-P/devolution/issues/47) | 26 Nov |
| [#15](https://github.com/Kiril-P/devolution/issues/15) | [#40](https://github.com/Kiril-P/devolution/issues/40) | 25 Nov |
| [#17](https://github.com/Kiril-P/devolution/issues/17) monitoring | [#45](https://github.com/Kiril-P/devolution/issues/45) | 26 Nov |
| [#18](https://github.com/Kiril-P/devolution/issues/18) | [#46](https://github.com/Kiril-P/devolution/issues/46) | 26 Nov |
| [#26](https://github.com/Kiril-P/devolution/issues/26) | [#36](https://github.com/Kiril-P/devolution/issues/36) | 25 Nov |
| [#37](https://github.com/Kiril-P/devolution/issues/37) | [#38](https://github.com/Kiril-P/devolution/issues/38) | 25 Nov |
| [#64](https://github.com/Kiril-P/devolution/issues/64) "While you were away" pop-up | [#71](https://github.com/Kiril-P/devolution/issues/71) | 26 Nov |
| [#65](https://github.com/Kiril-P/devolution/issues/65) stage-up celebration | [#70](https://github.com/Kiril-P/devolution/issues/70) | 26 Nov |
| [#78](https://github.com/Kiril-P/devolution/issues/78) contracts prototype in the browser + UI polish | [#72](https://github.com/Kiril-P/devolution/issues/72) | 26 Nov |
| [#74](https://github.com/Kiril-P/devolution/issues/74) contracts rules in progression | [#77](https://github.com/Kiril-P/devolution/issues/77) | 26 Nov |
| [#75](https://github.com/Kiril-P/devolution/issues/75) contracts storage and endpoints | [#79](https://github.com/Kiril-P/devolution/issues/79) | 26 Nov |
| [#76](https://github.com/Kiril-P/devolution/issues/76) contracts on Azure (http engine + CD) | [#80](https://github.com/Kiril-P/devolution/issues/80), [#82](https://github.com/Kiril-P/devolution/issues/82) | 26 Nov |
| [#83](https://github.com/Kiril-P/devolution/issues/83) contracts board catches up after 8 h away | [#86](https://github.com/Kiril-P/devolution/issues/86) | 26 Nov |
| [#84](https://github.com/Kiril-P/devolution/issues/84) catalog client checks upgrade values | [#85](https://github.com/Kiril-P/devolution/issues/85) | 26 Nov |

  The sprint goal was reached: the first CD run that deployed to Azure succeeded on 25 Nov 21:05 (after the GHCR image-publishing fix in [#54](https://github.com/Kiril-P/devolution/issues/54)), and the first core feature was live with [#50](https://github.com/Kiril-P/devolution/issues/50) and [#57](https://github.com/Kiril-P/devolution/issues/57) on 25–26 Nov. All selected items were closed by 26 Nov.
- **Not done (and why):** "Hello World on Azure by 20 Nov" slipped to 25 Nov, because the team started on 18 Nov and most feature PRs were opened only on 23–24 Nov.
- **Feedback (from the team's own test):** change the clicker into a studio tycoon with this vision:
  - **Two currencies.** Lines of code (LOC) come from clicking *Write code* and from employees, and are spent on contracts and apps. Money comes from contracts and published apps, and is spent on hiring, upgrades and unlocks.
  - **Contracts** for quick money, mostly early on: small, medium and large client jobs with a payout stated upfront, a LOC requirement and bugs to fix. Payouts grow with the in-game year and with the studio's output.
  - **Bugs and QA.** Bugs appear while coding; the player fixes one with a short multiple-choice code question (fix the error, safe execution, predict the output). A QA upgrade lets employees fix bugs slowly in the background. Shipping with bugs lowers sales, and the game must tell the player.
  - **Own apps** for passive income: the size sets the LOC cost, feature slots and lifespan; genre and topic pairs have good or bad synergy; more platforms and features reach more users but cost LOC and add bugs; the player picks paid, subscription or ads. Revenue spikes at launch, moves with the market, then fades.
  - **Unlocks and upgrades:** options unlock with app experience, with the calendar (for example mobile in the late 2000s) and with money. Upgrades come in four groups: R&D unlocks and QA automation, hiring milestones, DevOps and architecture, office and hardware.
  - **Real timeline:** the game starts on 1 Jan 2000; real rivals launch on their historical dates and compete with similar apps, and a market panel shows trending and saturated markets.
  - **What came of it:** design v3 and ADR-9, built in Sprint 2 ([#92](https://github.com/Kiril-P/devolution/issues/92)–[#95](https://github.com/Kiril-P/devolution/issues/95), 27 Nov).
- **Stakeholder feedback:** none from outside the team recorded.

## Retrospective
- **Date / attendees:** no separate retrospective was written down; it was part of the WhatsApp discussion above.
- **Went well / to improve** (from the record, not a meeting outcome): testing the game together showed early that the clicker was not the game we wanted, so the team changed course before building more on it. The cost was rebuilding the engine as v3 four days before the hand-in.
- **Agreements for next sprint:** none written down.

**Observations from the record** (not the outcome of a meeting):
- **Work arrived in one batch.** Only [#21](https://github.com/Kiril-P/devolution/issues/21) and [#22](https://github.com/Kiril-P/devolution/issues/22) were opened before 23 Nov; 16 PRs were opened on 23–24 Nov, and the milestone's items were closed between 24 and 26 Nov.
- **Done before deployed.** [#4](https://github.com/Kiril-P/devolution/issues/4) and [#7](https://github.com/Kiril-P/devolution/issues/7) were closed on 24 Nov, before any CD run had succeeded, so at that moment they did not yet meet Definition of Done item 3 ("deployed").
- **Reviews held.** Every PR merged in this sprint had an approval from another member (branch protection, [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §7).
