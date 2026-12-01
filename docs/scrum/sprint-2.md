# Sprint 2 (19–24 Nov 2026)

> Write down only what really happened. Leave `TODO(team)` where information is missing. Never invent meetings, attendees or outcomes.
> Facts below come from git history, issues, pull requests and the [GitHub Project](https://github.com/users/Kiril-P/projects/4) (milestone "Sprint 2 (19–24 Nov)"). Dates and times are in UTC, as GitHub shows them.

**Assignment goal for this sprint:** MVP complete, monitoring, documentation

**Deadline change during the sprint:** the hand-in moved from 24 Nov to 1 Dec ([the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §1, updated 23 Nov). The work left in this milestone was finished on 25–26 Nov, inside Sprint 3 (`sprint-3.md`).

| Role | Member |
|---|---|
| Product Owner | Kiril |
| Scrum Master | Declan |
| Developers | Nico, Georgy, Will, Rodrigo |

## Sprint Planning
- **Date / attendees:** Held in the team's WhatsApp group (discussion and votes), not as an in-person meeting; tasks were then assigned on the GitHub Project board. Exact dates and attendees weren't written down.
- **Sprint Goal:** no separate goal was written down. The goal written down before the sprint ([the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §5, 18 Nov) was "Hello World deployed by the pipeline" by 20 Nov, then the MVP core loop, monitoring and docs by 24 Nov, with pipeline work before features.
- **Items selected:** the 21 issues in the milestone "Sprint 2 (19–24 Nov)". Issues [#1](https://github.com/Kiril-P/devolution/issues/1)–[#18](https://github.com/Kiril-P/devolution/issues/18) were put in it when the backlog was created on 18 Nov; [#26](https://github.com/Kiril-P/devolution/issues/26) (23 Nov), [#30](https://github.com/Kiril-P/devolution/issues/30) and [#37](https://github.com/Kiril-P/devolution/issues/37) (24 Nov) were added during the sprint.

| WS | Items |
|---|---|
| A Azure + CD | [#1](https://github.com/Kiril-P/devolution/issues/1), [#2](https://github.com/Kiril-P/devolution/issues/2), [#3](https://github.com/Kiril-P/devolution/issues/3) |
| B Progression | [#7](https://github.com/Kiril-P/devolution/issues/7), [#8](https://github.com/Kiril-P/devolution/issues/8), [#9](https://github.com/Kiril-P/devolution/issues/9), [#10](https://github.com/Kiril-P/devolution/issues/10) |
| C Catalog | [#4](https://github.com/Kiril-P/devolution/issues/4), [#5](https://github.com/Kiril-P/devolution/issues/5), [#6](https://github.com/Kiril-P/devolution/issues/6) |
| D Game screen | [#11](https://github.com/Kiril-P/devolution/issues/11), [#12](https://github.com/Kiril-P/devolution/issues/12), [#13](https://github.com/Kiril-P/devolution/issues/13), [#37](https://github.com/Kiril-P/devolution/issues/37) |
| E Editor and scene | [#14](https://github.com/Kiril-P/devolution/issues/14), [#15](https://github.com/Kiril-P/devolution/issues/15), [#26](https://github.com/Kiril-P/devolution/issues/26) |
| F CI and monitoring | [#16](https://github.com/Kiril-P/devolution/issues/16), [#17](https://github.com/Kiril-P/devolution/issues/17), [#18](https://github.com/Kiril-P/devolution/issues/18) |
| G Docs | [#30](https://github.com/Kiril-P/devolution/issues/30) |

## Sprint Review
- **Date / attendees:** Held in the team's WhatsApp group (discussion and votes), not as an in-person meeting; tasks were then assigned on the GitHub Project board. Exact dates and attendees weren't written down.
- **Done by the end of 24 Nov:**
  - Definition of Done and Sprint 0 record, [#22](https://github.com/Kiril-P/devolution/issues/22) (merged 22 Nov).
  - Azure resources provisioned once with `infrastructure/azure/provision.sh` on 23 Nov (recorded by Nicolas in `AI_USAGE.md`); the CI/CD and provisioning PR [#23](https://github.com/Kiril-P/devolution/issues/23) was opened on 23 Nov and merged on 25 Nov.
  - Spec v2 for the core loop, [#31](https://github.com/Kiril-P/devolution/issues/31) (closes [#30](https://github.com/Kiril-P/devolution/issues/30), merged 24 Nov 23:41).
  - Service template and progression skeleton, [#32](https://github.com/Kiril-P/devolution/issues/32) (closes [#4](https://github.com/Kiril-P/devolution/issues/4), [#7](https://github.com/Kiril-P/devolution/issues/7), merged 24 Nov 23:43).
- **Not done by 24 Nov (and why):** the other 17 items, including the pipeline deploy. Nothing was deployed to Azure by the pipeline during the sprint: the CD workflow reached `main` with [#23](https://github.com/Kiril-P/devolution/issues/23) on 25 Nov, its runs failed until [#54](https://github.com/Kiril-P/devolution/issues/54), and the first green CD run was on 25 Nov 21:05. Why, from the record: the late start on 18 Nov (see `sprint-1.md`), and most feature PRs were opened only on 24 Nov.
- **Finished after the sprint (25–26 Nov):**

| Issue | PR | Merged |
|---|---|---|
| [#1](https://github.com/Kiril-P/devolution/issues/1), [#2](https://github.com/Kiril-P/devolution/issues/2), [#3](https://github.com/Kiril-P/devolution/issues/3), [#16](https://github.com/Kiril-P/devolution/issues/16) | [#23](https://github.com/Kiril-P/devolution/issues/23), [#42](https://github.com/Kiril-P/devolution/issues/42), [#54](https://github.com/Kiril-P/devolution/issues/54), [#57](https://github.com/Kiril-P/devolution/issues/57) | 25–26 Nov |
| [#5](https://github.com/Kiril-P/devolution/issues/5) | [#33](https://github.com/Kiril-P/devolution/issues/33), [#41](https://github.com/Kiril-P/devolution/issues/41), [#34](https://github.com/Kiril-P/devolution/issues/34) | 25 Nov |
| [#6](https://github.com/Kiril-P/devolution/issues/6) | [#43](https://github.com/Kiril-P/devolution/issues/43) | 26 Nov |
| [#8](https://github.com/Kiril-P/devolution/issues/8) | [#49](https://github.com/Kiril-P/devolution/issues/49), [#55](https://github.com/Kiril-P/devolution/issues/55) | 25 Nov |
| [#9](https://github.com/Kiril-P/devolution/issues/9) | [#50](https://github.com/Kiril-P/devolution/issues/50) | 25 Nov |
| [#10](https://github.com/Kiril-P/devolution/issues/10) | [#51](https://github.com/Kiril-P/devolution/issues/51), [#56](https://github.com/Kiril-P/devolution/issues/56) | 25 Nov |
| [#11](https://github.com/Kiril-P/devolution/issues/11) | [#34](https://github.com/Kiril-P/devolution/issues/34) | 25 Nov |
| [#12](https://github.com/Kiril-P/devolution/issues/12) | [#35](https://github.com/Kiril-P/devolution/issues/35), [#39](https://github.com/Kiril-P/devolution/issues/39) | 25 Nov |
| [#13](https://github.com/Kiril-P/devolution/issues/13) | [#44](https://github.com/Kiril-P/devolution/issues/44) | 25 Nov |
| [#14](https://github.com/Kiril-P/devolution/issues/14) | [#47](https://github.com/Kiril-P/devolution/issues/47) | 26 Nov |
| [#15](https://github.com/Kiril-P/devolution/issues/15) | [#40](https://github.com/Kiril-P/devolution/issues/40) | 25 Nov |
| [#17](https://github.com/Kiril-P/devolution/issues/17) | [#45](https://github.com/Kiril-P/devolution/issues/45) | 26 Nov |
| [#18](https://github.com/Kiril-P/devolution/issues/18) | [#46](https://github.com/Kiril-P/devolution/issues/46) | 26 Nov |
| [#26](https://github.com/Kiril-P/devolution/issues/26) | [#36](https://github.com/Kiril-P/devolution/issues/36) | 25 Nov |
| [#37](https://github.com/Kiril-P/devolution/issues/37) | [#38](https://github.com/Kiril-P/devolution/issues/38) | 25 Nov |

  The milestone was closed on 26 Nov with all 21 items closed.
- **Stakeholder feedback:** none recorded.

## Retrospective
- **Date / attendees:** Held in the team's WhatsApp group (discussion and votes), not as an in-person meeting; tasks were then assigned on the GitHub Project board. Exact dates and attendees weren't written down.
- **Went well / to improve:** Not written down; the team discussed the sprint in its WhatsApp group (see the observations below).
- **Agreements for next sprint:** none written down.

**Observations from the record** (not the outcome of a meeting):
- **Work arrived in one batch at the end.** Only [#21](https://github.com/Kiril-P/devolution/issues/21) and [#22](https://github.com/Kiril-P/devolution/issues/22) were opened before 23 Nov, 16 PRs were opened on 23–24 Nov, and all 21 items were closed between 24 and 26 Nov.
- **Done before deployed.** [#4](https://github.com/Kiril-P/devolution/issues/4) and [#7](https://github.com/Kiril-P/devolution/issues/7) were closed on 24 Nov, before any CD run had succeeded, so they did not yet meet Definition of Done item 3 ("deployed").
- **Reviews held.** Every PR merged in this period had an approval from another member (branch protection, [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §7).
