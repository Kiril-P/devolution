# Sprint 2 (27 Nov – 1 Dec 2026)

> Write down only what really happened. Leave `TODO(team)` where information is missing. Never invent meetings, attendees or outcomes.
> Facts below come from git history, issues, pull requests and the [GitHub Project](https://github.com/users/Kiril-P/projects/4) (milestone "Sprint 2 (27 Nov–1 Dec)"). Dates and times are in UTC, as GitHub shows them. This file was written from the record on 29 Nov as "Sprint 3"; the final version section was added on 1 Dec, and on 1 Dec it became Sprint 2.

**Numbering:** this was "Sprint 3 (25 Nov–1 Dec)" until 1 Dec, when the team renumbered the sprints by what actually happened and moved the start to 27 Nov, the day design v3 reached `main`. Why, and the full timeline: [`sprint-1.md`](sprint-1.md#why-there-are-three-sprints-team-decision-1-dec).

**Assignment goal for this sprint:** MVP complete, monitoring, documentation (the assignment's Sprint 2 goal), on top of the new studio-tycoon design chosen at the Sprint 1 review.

| Role | Member |
|---|---|
| Product Owner | Will |
| Scrum Master | Declan |
| Developers | Kiril, Nico, Georgy, Rodrigo |

## Sprint Planning
- **Date / attendees:** Held in the team's WhatsApp group (discussion and votes), not as an in-person meeting; tasks were then assigned on the GitHub Project board. Exact dates and attendees weren't written down.
- **Sprint Goal:** build the studio tycoon chosen at the Sprint 1 review and hand in. The milestone description (26 Nov) reads "Release 2 and hand-in: contracts, polish, docs, review rehearsal."
- **Items selected:** the issues in the milestone "Sprint 2 (27 Nov–1 Dec)":
  - Hand-in and compliance: [#19](https://github.com/Kiril-P/devolution/issues/19), [#20](https://github.com/Kiril-P/devolution/issues/20), [#59](https://github.com/Kiril-P/devolution/issues/59), [#61](https://github.com/Kiril-P/devolution/issues/61), [#62](https://github.com/Kiril-P/devolution/issues/62), [#63](https://github.com/Kiril-P/devolution/issues/63), [#68](https://github.com/Kiril-P/devolution/issues/68)
  - Credited extras: [#60](https://github.com/Kiril-P/devolution/issues/60), [#69](https://github.com/Kiril-P/devolution/issues/69)
  - Game: [#58](https://github.com/Kiril-P/devolution/issues/58), [#66](https://github.com/Kiril-P/devolution/issues/66), [#67](https://github.com/Kiril-P/devolution/issues/67), [#106](https://github.com/Kiril-P/devolution/issues/106)
- **Added during the sprint without a milestone** (created 26–27 Nov, mostly after playtests; they were given the milestone on 29 Nov): [#87](https://github.com/Kiril-P/devolution/issues/87), [#90](https://github.com/Kiril-P/devolution/issues/90), [#92](https://github.com/Kiril-P/devolution/issues/92), [#93](https://github.com/Kiril-P/devolution/issues/93), [#94](https://github.com/Kiril-P/devolution/issues/94), [#95](https://github.com/Kiril-P/devolution/issues/95), [#100](https://github.com/Kiril-P/devolution/issues/100), [#102](https://github.com/Kiril-P/devolution/issues/102), [#104](https://github.com/Kiril-P/devolution/issues/104), [#108](https://github.com/Kiril-P/devolution/issues/108), [#109](https://github.com/Kiril-P/devolution/issues/109), [#110](https://github.com/Kiril-P/devolution/issues/110), [#111](https://github.com/Kiril-P/devolution/issues/111), [#119](https://github.com/Kiril-P/devolution/issues/119), [#126](https://github.com/Kiril-P/devolution/issues/126).

## Sprint Review
- **Date / attendees:** not held yet at the hand-in; the Sprint Review is planned with the course (GA §8).
- **Done (closed, with the PRs that closed them):**

| Issue | What | PR | Merged |
|---|---|---|---|
| [#61](https://github.com/Kiril-P/devolution/issues/61) | README ready for hand-in | [#81](https://github.com/Kiril-P/devolution/issues/81), [#89](https://github.com/Kiril-P/devolution/issues/89) | 26–27 Nov |
| [#87](https://github.com/Kiril-P/devolution/issues/87) | Code review minigame | [#88](https://github.com/Kiril-P/devolution/issues/88) | 27 Nov |
| [#90](https://github.com/Kiril-P/devolution/issues/90) | More office and DevOps upgrades | no PR is linked to this issue | closed 27 Nov |
| [#92](https://github.com/Kiril-P/devolution/issues/92)–[#95](https://github.com/Kiril-P/devolution/issues/95) | v3 rules engine, game screen and editor, catalog definitions, progression saves | [#96](https://github.com/Kiril-P/devolution/issues/96), [#97](https://github.com/Kiril-P/devolution/issues/97), [#98](https://github.com/Kiril-P/devolution/issues/98), [#99](https://github.com/Kiril-P/devolution/issues/99) | 27 Nov |
| [#100](https://github.com/Kiril-P/devolution/issues/100) | Production stats | [#101](https://github.com/Kiril-P/devolution/issues/101) | 27 Nov |
| [#102](https://github.com/Kiril-P/devolution/issues/102) | Playtest display bugs | [#103](https://github.com/Kiril-P/devolution/issues/103) | 27 Nov |
| [#104](https://github.com/Kiril-P/devolution/issues/104) | Apps vs contracts balance | [#105](https://github.com/Kiril-P/devolution/issues/105) | 27 Nov |
| [#106](https://github.com/Kiril-P/devolution/issues/106) | Balance pass after the playtest | [#107](https://github.com/Kiril-P/devolution/issues/107) | 27 Nov |
| [#108](https://github.com/Kiril-P/devolution/issues/108) | Per-project priority (later replaced by [#120](https://github.com/Kiril-P/devolution/issues/120) and [#136](https://github.com/Kiril-P/devolution/issues/136)) | [#112](https://github.com/Kiril-P/devolution/issues/112) | 27 Nov |
| [#109](https://github.com/Kiril-P/devolution/issues/109) | Studio levels gate features; onboarding | [#114](https://github.com/Kiril-P/devolution/issues/114), [#116](https://github.com/Kiril-P/devolution/issues/116) | 27 Nov |
| [#110](https://github.com/Kiril-P/devolution/issues/110) | Move office as its own taskbar action | [#113](https://github.com/Kiril-P/devolution/issues/113) | 27 Nov |
| [#111](https://github.com/Kiril-P/devolution/issues/111) | Desks and remote seats per office | [#115](https://github.com/Kiril-P/devolution/issues/115) | 27 Nov |

- **Merged without an issue** (each PR has a description, but no backlog item): [#73](https://github.com/Kiril-P/devolution/issues/73) (tutorial guide Borja, 26 Nov, just before this sprint), [#91](https://github.com/Kiril-P/devolution/issues/91) (README team table), [#117](https://github.com/Kiril-P/devolution/issues/117), [#118](https://github.com/Kiril-P/devolution/issues/118), [#120](https://github.com/Kiril-P/devolution/issues/120), [#121](https://github.com/Kiril-P/devolution/issues/121), [#122](https://github.com/Kiril-P/devolution/issues/122), [#123](https://github.com/Kiril-P/devolution/issues/123), [#127](https://github.com/Kiril-P/devolution/issues/127) (playtest changes, 27–28 Nov), [#130](https://github.com/Kiril-P/devolution/issues/130)–[#138](https://github.com/Kiril-P/devolution/issues/138) (playtest fixes, UI rules, guided opening, playtest telemetry, 28 Nov).
- **Partly done:** [#119](https://github.com/Kiril-P/devolution/issues/119) track record ([#124](https://github.com/Kiril-P/devolution/issues/124) merged into `main`; [#125](https://github.com/Kiril-P/devolution/issues/125) merged into the [#124](https://github.com/Kiril-P/devolution/issues/124) branch) and [#126](https://github.com/Kiril-P/devolution/issues/126) balancing telemetry ([#128](https://github.com/Kiril-P/devolution/issues/128) merged into `main`; [#129](https://github.com/Kiril-P/devolution/issues/129) merged into the [#128](https://github.com/Kiril-P/devolution/issues/128) branch). Both issues were closed on 29 Nov.
- **Still open at the hand-in:** [#19](https://github.com/Kiril-P/devolution/issues/19) and [#170](https://github.com/Kiril-P/devolution/issues/170) (these Scrum records, closed by the PR that renumbered the sprints), [#20](https://github.com/Kiril-P/devolution/issues/20) (`submission` tag) and [#68](https://github.com/Kiril-P/devolution/issues/68) (demo change, merged live at the Sprint Review).
- **Stakeholder feedback:** none from outside the team recorded; the team's own playtests (27–28 Nov) drove most of the issues above.

## Final version (30 Nov – 1 Dec)

**Decision for the final version** (summarised from the commits merged on 30 Nov and 1 Dec): finish the game rather than grow it. The last two days went into tune the pace and balance on the live build, fix the bugs the playtests found, make deploys more reliable, add the credited extras, and make the docs match what runs.

- **Pace and balance.** A game day now takes 1.5 s instead of 2 (a year is 9 minutes), and studio levels need more XP ([#158](https://github.com/Kiril-P/devolution/issues/158)). Early-2000s must-have features arrived: an app missing one now earns 15% less, and XP was retuned for a 150–200 minute game ([#167](https://github.com/Kiril-P/devolution/issues/167)). The balance pass on the live build was written up ([#159](https://github.com/Kiril-P/devolution/issues/159)).
- **Playtest fixes.** Saves keep working while a strike pushes cash below zero ([#156](https://github.com/Kiril-P/devolution/issues/156)), and Borja now tells the player how to end a long strike ([#179](https://github.com/Kiril-P/devolution/issues/179)). A quiet "Catalog offline" note appears when the catalog stops answering ([#157](https://github.com/Kiril-P/devolution/issues/157)), and purchases now cope with a catalog that is still waking up ([#168](https://github.com/Kiril-P/devolution/issues/168)). A line in Settings was reworded ([#163](https://github.com/Kiril-P/devolution/issues/163)).
- **Pipeline and Azure.** The Azure setup also exists as Bicep, checked against the live resources ([#165](https://github.com/Kiril-P/devolution/issues/165)). Every green deploy is tagged `v0.N` with a GitHub release ([#162](https://github.com/Kiril-P/devolution/issues/162)). CD retries a Container App update that fails on a temporary Azure error ([#177](https://github.com/Kiril-P/devolution/issues/177)), and CI and tests no longer print deprecation warnings ([#178](https://github.com/Kiril-P/devolution/issues/178)).
- **Docs and hand-in.** The README and ADRs match what happened, and the leaked-secret procedure is written ([#160](https://github.com/Kiril-P/devolution/issues/160)). The data-model doc matches the migrations, and a test keeps it that way ([#166](https://github.com/Kiril-P/devolution/issues/166)). The live checks are recorded in the compliance matrix ([#169](https://github.com/Kiril-P/devolution/issues/169)). Old kickoff files left the repository root and the AI usage log grew ([#146](https://github.com/Kiril-P/devolution/issues/146), [#182](https://github.com/Kiril-P/devolution/issues/182)), and an individual contribution template was added ([#181](https://github.com/Kiril-P/devolution/issues/181)).

## Retrospective
- **Date / attendees:** not held yet at the hand-in.
- **Went well / to improve:** not held yet (see the observations below).
- **Agreements for next sprint:** not held yet. The main agreement is presented at the Sprint Review (GA §8).

**Observations from the record** (not the outcome of a meeting):
- **The pipeline worked for the whole sprint.** The first green CD run was on 25 Nov, in Sprint 1 ([#54](https://github.com/Kiril-P/devolution/issues/54)); every merge to `main` since then deploys to Azure through CD.
- **CI outage.** On 27–28 Nov GitHub Actions stopped starting jobs on the then-private repository because of the account's billing. [#118](https://github.com/Kiril-P/devolution/issues/118), [#121](https://github.com/Kiril-P/devolution/issues/121), [#122](https://github.com/Kiril-P/devolution/issues/122) and [#123](https://github.com/Kiril-P/devolution/issues/123) (merged 28 Nov, about 00:30–00:40) have no CI checks on them. With the group's OK the repository was made public so Actions runs for free, and CI came back on 28 Nov.
- **Scope grew while documentation items stayed open.** [the kickoff plan](https://github.com/Kiril-P/devolution/blob/1036d46/plan.md) §3 keeps contracts (Release 2) out "until Release 1 is deployed and documented". Contracts work started on 26 Nov at the end of Sprint 1 ([#72](https://github.com/Kiril-P/devolution/issues/72), [#74](https://github.com/Kiril-P/devolution/issues/74)–[#76](https://github.com/Kiril-P/devolution/issues/76)), the v3 rework followed on 27 Nov ([#92](https://github.com/Kiril-P/devolution/issues/92)–[#95](https://github.com/Kiril-P/devolution/issues/95)), and about 30 more game PRs were merged on 27–28 Nov, while [#59](https://github.com/Kiril-P/devolution/issues/59), [#62](https://github.com/Kiril-P/devolution/issues/62) and [#63](https://github.com/Kiril-P/devolution/issues/63) were still open.
- **Merge conflicts in shared files.** Many branches had to merge `main` back in before they could merge (about 60 such merge commits are on `main`). `AI_USAGE.md`, which every PR adds a row to, was one of the files that conflicted (team notes).
- **The board fell behind the issues.** Issues created on 26–27 Nov ([#83](https://github.com/Kiril-P/devolution/issues/83) onwards) were not added to the GitHub Project until 29 Nov, when the board was made public and every card was brought in line with GitHub.
- **Reviews held.** Every PR merged since the kickoff PR ([#21](https://github.com/Kiril-P/devolution/issues/21)) had an approval from another member.

## Next sprint

What the team would do in a next sprint is presented at the Sprint Review (GA §8 point 4). Proposed from what the record still shows as weak; the team confirms it at the review:

- **Pacing gaps the balance bot found.** A casual player waits about 36 minutes on level 3 and about 27 on level 14 (review of [#158](https://github.com/Kiril-P/devolution/pull/158)), and no test checks those gaps yet.
- **A human playtest of the late game** (2025–2050), which so far only the balance bot has played through.
- **More players in the telemetry.** `/telemetry/summary` splits playtests by build, so the next balance changes can be measured on real games instead of the bot alone.
