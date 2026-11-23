# AI Usage

One row per significant piece of AI-assisted work, including workflows, Dockerfiles and IaC (GA §7). Add your row **in the same PR** as the work.

| Date | Member | Tool | What it helped with | Files / PR | How the output was checked and changed |
|---|---|---|---|---|---|
| 2026-11-18 | TODO(Kiril, add your full name and GitHub) | AI coding agent in T3 Code | Reviewed the initial product idea against the assignment PDFs. Drafted the plan, game design doc (from the team brainstorm), spec, compliance matrix, decision records (proposed), DoD, sprint templates, agent instructions and backlog issues. | `docs/`, `AGENTS.md`, `README.md`, `plan.md`, `game-design.md`, `KICKOFF.md`, initial issues | TODO: what the team read, agreed on and changed |
| 2026-11-23 | TODO(Kiril) | AI coding agent (Claude Code) | Service template (health, JSON request log, error shape, migration runner, Dockerfile) for both services, first migrations, docker-compose with two SQL Servers, `.env.example`. | `services/`, `docker-compose.yml`, `.env.example`, README | TODO(Kiril): ran `docker compose up --build`, checked both `/health` = 200, 503 with the DB stopped, migration retry on restart, container runs as non-root; ruff + pytest pass in both services. |
| 2026-11-23 | TODO(Kiril) | AI coding agent (Claude Code) | Frontend skeleton: Vite + React + TS, runtime `config.js`, service health panel, number formatting, eslint/prettier/vitest setup, nginx image for compose. | `frontend/`, `docker-compose.yml`, README | TODO(Kiril): ran `docker compose up --build`, opened http://localhost:5173 and saw both services online; stopped `catalog-db` and saw catalog turn "degraded"; lint, format check, 7 tests and build pass. |
