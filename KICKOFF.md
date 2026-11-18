# KICKOFF: early context files (temporary)

> **Read this first.** The files listed below were added on **2026-11-18**, at the very start of the project, so that every team member and every AI agent has the full context from day one. They are **early drafts**. Many details will change, and most of these files should be **deleted or folded into the permanent docs** before the `submission` tag.

## Files at the repo root

| File | What it is | What to do with it later |
|---|---|---|
| `Group_Assignment.pdf` | The group assignment brief. **Authoritative.** | Keep while working. Delete before `submission` unless the team decides to keep it (the repo is private). |
| `a2-azure-deployment-guide.pdf` | The Azure deployment guide. Its last section, "Group project: the IE subscription", applies to us. **Authoritative.** | Same as above. |
| `plan.md` | Kickoff plan: critique of the first idea, scope cuts, work split, day-by-day timeline, open questions, team setup. | Delete once Sprint 2 is planned and the backlog/GitHub Project holds the plan. Move anything still true into `docs/scrum/` or `README.md`. |
| `game-design.md` | Creative direction: pitch, mechanics, eras, upgrade ideas, look and layout. | Delete once the game exists and `README.md` describes it, or keep a trimmed version. |
| `KICKOFF.md` | This file. | Delete together with the others. |

## Permanent docs (these stay, and are graded)
`README.md`, `AGENTS.md`, `docs/spec.md`, `docs/compliance-matrix.md`, `docs/decisions.md`, `docs/data-model.md`, `docs/scrum/*`, `AI_USAGE.md`.

## Where everything from the first brainstorm went
The original brainstorm handoff was split up:
- Its game sections (concept, mechanics, eras, look and feel) → `game-design.md`.
- Its engineering and assignment sections (architecture, Docker, Azure, CI/CD, monitoring, Scrum, docs, MVP checklist, development order) → `docs/spec.md`, `docs/compliance-matrix.md` and `plan.md`, with every deliberate change listed in `plan.md` §2.

If you find something in the PDFs that none of these files cover, add it to `docs/compliance-matrix.md`.
