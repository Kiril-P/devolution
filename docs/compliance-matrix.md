# Compliance Matrix

Every requirement in the assignment, where we meet it, and how far along it is. **GA** = the course’s Group Assignment brief. **AG** = the course’s Azure deployment guide.

The Status column uses five levels: `pending` → `implemented` (code merged) → `local` (checked with compose) → `ci` (checked in CI) → `deployed` (checked on Azure). Only move an item up when the check has really been done.

| Ref | Requirement | How we meet it | WS | Status |
|---|---|---|---|---|
| GA §1 | `main` deployable at all times | Branch protection + CI required + CD health gate | A/F | pending |
| GA §2 | PO + SM rotate each sprint, recorded | `docs/scrum/sprint-N.md` header | G | pending |
| GA §2 | Backlog in GitHub Projects, user stories + acceptance criteria | Issues use the user-story template and are added to the Project | G | pending |
| GA §2 | Planning/Review/Retro written up | `docs/scrum/sprint-{0,1,2}.md` | G | pending |
| GA §2 | DoD: reviewed PR, CI green, deployed | `docs/scrum/definition-of-done.md`, PR template | G | implemented |
| GA §2 | Every change via PR approved by another member; no direct push | Branch protection: 1 approval, required checks, no bypass | A | pending |
| GA §3a | Static UI on Azure Static Web Apps | `frontend/` → SWA `<prefix>-ui` | D/A | pending |
| GA §3a | One entity with full CRUD | Catalog `upgrades` + editor page | C/E | pending |
| GA §3a | One feature beyond CRUD | Server-side save validation (`services/progression/app/domain/saves.py`): every save is checked against the game rules (prices, gates, time, LOC and cash bounds) using definitions fetched from catalog | B | pending |
| GA §3a | Python FastAPI backend, static frontend | spec §2 | B/C/D | pending |
| GA §3a | Exactly two services, own container + own DB, HTTP between them | spec §1 | B/C | pending |
| GA §3a | CORS restricted to UI origin, in code | `CORS_ORIGINS` env + FastAPI CORSMiddleware (AG step 5: **not** ingress CORS) | B/C | pending |
| GA §3a | Dockerfile per container: no `COPY . .`, no secrets, pinned deps, non-root | spec §3 | B/C | pending |
| GA §3a | `docker-compose.yml` brings the system up from a clean clone | compose + `.env.example` | C | local |
| GA §3a | Versioned migrations applied on startup | `migrations/NNNN_*.sql` + `migrate.py` | B/C | local |
| GA §3a | `GET /health` on each service | spec §3 | B/C | local |
| GA §3a | One log line per request (method, path, status, duration) | JSON middleware, spec §3 | B/C | pending |
| GA §3a | No secrets in repo; leaked-secret procedure | `.gitignore`, GitHub secrets, secret scanning on | all | pending |
| GA §3b | `docs/decisions.md` justifies the choices | 6 ADRs | G | implemented (draft) |
| GA §3c | No auth beyond simple mechanism, no 3rd container, no brokers | Admin key on catalog writes only | C | pending |
| GA §4 | ACA Consumption, min 0 / max 1 replica | `infrastructure/azure/provision.sh` | A | pending |
| GA §4 / AG | 2 serverless SQL DBs, auto-pause 15 min, 2 GB, no free offer | provision script | A | pending |
| GA §4 | Images in GHCR | CD pushes `:<sha>` | A | pending |
| GA §4 | One SWA `<prefix>-ui` | provision script | A | pending |
| GA §4 | Only env vars/secrets for config; nothing manual after setup | provision script + CD | A | pending |
| GA §4 | Setup scripted (az CLI) or IaC | `provision.sh` (Bicep is a credited extra) | A | pending |
| GA §4 | Own RG `rg-sdd-<class>-g<N>`, max 2 ACA / 2 DB / 1 SWA, prefix naming | provision script variables | A | pending |
| GA §4 / AG | Pipeline uses the group identity (OIDC federated credential) | `azure/login` with client/tenant/subscription IDs | A | pending |
| GA §4 | Log Analytics of the ACA environment; INFO, no bodies | env created with a workspace | A/F | pending |
| GA §5 | CI on every PR + push: lint, format, tests, coverage ≥70% **per service core**, image build | `ci.yml`: one job per service with `--cov-fail-under=70` | F | ci |
| GA §5 | (Recommended) dependency/security scan | pip-audit, npm audit, Bandit SAST | F | ci |
| GA §5 | CD on main: SHA-tagged images, deploy only if CI passed, migrations, `/health` gate | `cd.yml` calls `ci.yml` via `workflow_call` | A | pending |
| GA §5 | (Credited) IaC / release tags / revisions canary / smoke test | Smoke test: `infrastructure/smoke/smoke-test.sh`, CD step after the health gate (#18); the rest only if there's time | A/F | implemented (smoke test; not yet run on Azure) |
| GA §6 | Request logs queryable in Log Analytics | `monitoring/queries.kql` (table `ContainerAppConsoleLogs_CL`) | F | implemented (not yet run against a workspace) |
| GA §6 | Dashboard: request count, error rate, response time | Workbook "DEVOLUTION" built from `queries.kql` by `monitoring/build_workbook.py`, created by `provision.sh`; CD doesn't update it, so re-run `provision.sh` after a route change (v3 moved the SLO to `/saves`) | F | implemented (not yet created in Azure) |
| GA §6 | One SLO + measuring query | 99% of `GET /saves/{save_id}` < 500 ms / 7 d; "SLO" query in `queries.kql` | F | implemented |
| GA §6 | Partial failure: other service keeps working, clear message + timeout | spec §1, §6: progression reads catalog with a 2 s timeout and falls back to its last good copy (or the bundled defaults), so saving keeps working; the browser plays on its cached definitions and shows an offline banner | B/E | pending |
| GA §7 | README: product, live URL, diagram, run/test locally, reproduce Azure, team + GitHub usernames | `README.md` | G/A | implemented |
| GA §7 | `docs/decisions.md` (4–6 ADRs) | | G | implemented (draft) |
| GA §7 | `docs/data-model.md` with diagram matching migrations | | B/C | pending |
| GA §7 | `docs/scrum/` DoD + one file per sprint | | G | pending |
| GA §7 | `AI_USAGE.md` incl. workflows, Dockerfiles, IaC | Work is logged in the originating PR. Member explanations and missing prompts still need confirmation | all | pending |
| GA §7 | Commit tagged `submission` on `main` before deadline | Hand-in on 1 December 2026 at 23:59 ([#20](https://github.com/Kiril-P/devolution/issues/20)) | G | pending |
| GA §8 | Live demo, change merged during review going through pipeline, dashboard + SLO, next sprint + retro | Track rehearsal and review evidence in [#68](https://github.com/Kiril-P/devolution/issues/68) | all | pending |
| GA §9 | Individual contribution statement on Blackboard | Each member, by themselves | all | pending |
| AG step 8 | GHCR packages public, `provenance: false` | After the first deploy | A | pending |
| AG step 8 | UI handles 503 cold start with a clear message | spec §8; `frontend/src/game/http.ts` (8 s timeout, local backup), connecting screen with Retry in `App.tsx` (#13) | D | implemented |
