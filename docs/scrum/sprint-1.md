# Sprint 1 (11–18 Nov 2026)

> Write down only what really happened. Leave `TODO(team)` where information is missing. Never invent meetings, attendees or outcomes.
> Facts below come from git history, issues, pull requests and the [GitHub Project](https://github.com/users/Kiril-P/projects/4). Dates are in UTC, as GitHub shows them. The roles and the review feedback were confirmed by the team on 1 Dec.

**Assignment goal for this sprint:** Skeleton deployed to Azure by the pipeline, then the first core feature end to end

| Role | Member |
|---|---|
| Product Owner | Rodrigo |
| Scrum Master | Georgy |
| Developers | Kiril, Nico, Declan, Will |

## What really happened

The repository did not exist until 18 Nov, the last day of the sprint, so nothing reached Git between 11 and 17 Nov. On 18 Nov:

- the repository was created (first commit `afe04c6`) and the kickoff files (plan, spec, compliance matrix, Definition of Done draft, Scrum templates) were merged through [#21](https://github.com/Kiril-P/devolution/issues/21);
- the initial backlog, issues [#1](https://github.com/Kiril-P/devolution/issues/1)–[#20](https://github.com/Kiril-P/devolution/issues/20), was created and labelled by workstream;
- the Sprint 0 meeting recorded in `sprint-0.md` took place.

The main outcome of the sprint was a product decision. The first version of the game was a clicker; after the team tested it together, it decided in its WhatsApp group to change the game to a bigger studio-tycoon vision (see the Sprint Review below).

**Date note:** by the dates in git, the clicker game reached `main` on 24–26 Nov ([#50](https://github.com/Kiril-P/devolution/issues/50), [#57](https://github.com/Kiril-P/devolution/issues/57)), and the new vision was merged on 27 Nov as design v3 (`docs/game-design-v3.md`, ADR-9 in `docs/decisions.md`, built in [#92](https://github.com/Kiril-P/devolution/issues/92)–[#95](https://github.com/Kiril-P/devolution/issues/95)). Both are after this sprint's planned dates; the team records the feedback as Sprint 1's.

The Sprint 1 goal was reached later, in Sprint 2 and Sprint 3: the first CD run that deployed to Azure succeeded on 25 Nov (after the GHCR image-publishing fix in [#54](https://github.com/Kiril-P/devolution/issues/54)), and the first core feature (create a game, write code) was deployed with [#50](https://github.com/Kiril-P/devolution/issues/50) and [#57](https://github.com/Kiril-P/devolution/issues/57) on 25–26 Nov.

## Sprint Planning
- **Date / attendees:** no separate meeting. The work was planned at the in-person kickoff on 18 Nov with everybody (`sprint-0.md`), and written into [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) the same day.
- **Sprint Goal:** the one in [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §5: "Hello World deployed by the pipeline" (both `/health` 200 on Azure, the UI on Static Web Apps, CD green) by 20 Nov, "the milestone everything else depends on".
- **Items selected:** none in GitHub. No issue existed before 18 Nov, and the backlog created that day went straight into the milestone "Sprint 2 (19–24 Nov)".

## Sprint Review
- **Date / attendees:** held in the team's WhatsApp group (discussion and votes), after the team tested the clicker game together. Probably 26 Nov: the clicker was complete on `main` that morning ([#57](https://github.com/Kiril-P/devolution/issues/57), 11:59), Kiril's v3 design work is logged in `AI_USAGE.md` on 26 Nov, and the design reached `main` on 27 Nov. Who took part wasn't written down.
- **Done:** repository, kickoff docs and backlog ([#21](https://github.com/Kiril-P/devolution/issues/21), [#1](https://github.com/Kiril-P/devolution/issues/1)–[#20](https://github.com/Kiril-P/devolution/issues/20)), all on 18 Nov; the first playable version, a clicker game, which the team tested (on `main` 24–26 Nov, see the date note).
- **Not done (and why):** pipeline deploy to Azure ([#3](https://github.com/Kiril-P/devolution/issues/3), done 25 Nov) and the first core feature end to end ([#9](https://github.com/Kiril-P/devolution/issues/9), done 25 Nov). Why: the team started work on 18 Nov.
- **Feedback (from the team's own test):** change the clicker into a studio tycoon with this vision:
  - **Two currencies.** Lines of code (LOC) come from clicking *Write code* and from employees, and are spent on contracts and apps. Money comes from contracts and published apps, and is spent on hiring, upgrades and unlocks.
  - **Contracts** for quick money, mostly early on: small, medium and large client jobs with a payout stated upfront, a LOC requirement and bugs to fix. Payouts grow with the in-game year and with the studio's output.
  - **Bugs and QA.** Bugs appear while coding; the player fixes one with a short multiple-choice code question (fix the error, safe execution, predict the output). A QA upgrade lets employees fix bugs slowly in the background. Shipping with bugs lowers sales, and the game must tell the player.
  - **Own apps** for passive income: the size sets the LOC cost, feature slots and lifespan; genre and topic pairs have good or bad synergy; more platforms and features reach more users but cost LOC and add bugs; the player picks paid, subscription or ads. Revenue spikes at launch, moves with the market, then fades.
  - **Unlocks and upgrades:** options unlock with app experience, with the calendar (for example mobile in the late 2000s) and with money. Upgrades come in four groups: R&D unlocks and QA automation, hiring milestones, DevOps and architecture, office and hardware.
  - **Real timeline:** the game starts on 1 Jan 2000; real rivals launch on their historical dates and compete with similar apps, and a market panel shows trending and saturated markets.
  - **What came of it:** design v3 and ADR-9, built in [#92](https://github.com/Kiril-P/devolution/issues/92)–[#95](https://github.com/Kiril-P/devolution/issues/95) (27 Nov).

## Retrospective
- **Date / attendees:** no separate retrospective was written down; it was part of the WhatsApp discussion above.
- **Went well / to improve** (from the record, not a meeting outcome): testing the game together showed early that the clicker was not the game we wanted, so the team changed course before building more on it. The cost was rebuilding the engine as v3 ([#92](https://github.com/Kiril-P/devolution/issues/92)–[#95](https://github.com/Kiril-P/devolution/issues/95)) four days before the hand-in. The late start was already covered by the Sprint 0 retrospective (18 Nov).
- **Agreements for next sprint:** none written down.

**Observations from the record** (not the outcome of a meeting):
- The late start meant Sprint 0 and Sprint 1 work both happened on 18 Nov in Git, and the "Hello World on Azure in the first days of Sprint 1" milestone (GA §1) slipped to 25 Nov.
- [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) (18 Nov) already set the order "pipeline first, then features" for the remaining time.
