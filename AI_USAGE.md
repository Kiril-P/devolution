# AI Usage

One row per significant piece of AI-assisted work, including workflows, Dockerfiles and IaC (GA §7). Add your row **in the same PR** as the work.

| Date | Member | Tool | What it helped with | Files / PR | How the output was checked and changed |
|---|---|---|---|---|---|
| 2026-11-18 | TODO(Kiril, add your full name and GitHub) | AI coding agent in T3 Code | Reviewed the initial product idea against the assignment PDFs. Drafted the plan, game design doc (from the team brainstorm), spec, compliance matrix, decision records (proposed), DoD, sprint templates, agent instructions and backlog issues. | `docs/`, `AGENTS.md`, `README.md`, `plan.md`, `game-design.md`, `KICKOFF.md`, initial issues | TODO: what the team read, agreed on and changed |
| 2026-11-23 | Kiril-P (TODO(Kiril): full name) | AI coding agent (Claude Code) | Service template (health, JSON request log, error shape, migration runner, Dockerfile) for both services, their first migrations, and the fixes from the #32 review (500 inside CORS, GO batches, pinned image and dependencies, named constraints and value checks). | `services/` | The agent ran: ruff and pytest in both services (18 tests each, domain coverage 100%); both images build and run as non-root; both migrations applied on SQL Server 2022 in compose, and the CHECKs rejected bad rows. TODO(Kiril): what you read and changed yourself. |
| 2026-11-23 | TODO(Kiril) | AI coding agent (Claude Code) | docker-compose with one SQL Server per service, `.env.example` with fake local values, README run steps. | `docker-compose.yml`, `.env.example`, `README.md` | TODO(Kiril): `docker compose up --build` from a clean state; both `/health` = 200, migrations applied, catalog `/health` = 503 with its DB stopped; `down -v` cleans up. |
