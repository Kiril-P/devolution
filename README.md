# DEVOLUTION

An idle/clicker game about how software engineering devolves, from one tired developer in a basement to an AI that writes code nobody reads.

Click **WRITE CODE** to earn lines of code (LOC). Spend them on interns, developers and AI agents that write code for you while you're away. Watch your **technical debt** grow: every shortcut slows you down until you pay for refactoring.

> **Status:** project kickoff. Nothing is deployed yet. See [`plan.md`](plan.md).

**Live URL:** `TODO(A): https://<prefix>-ui…azurestaticapps.net`

## Architecture

```
 Browser ── static UI (Azure Static Web Apps)
   ├──► progression service (Container App, FastAPI) ── progression DB (Azure SQL serverless)
   │         │ HTTP, only for purchases (2 s timeout)
   └──► catalog service (Container App, FastAPI) ────── catalog DB (Azure SQL serverless)
```

- **progression** owns the game saves, the LOC balance, production, technical debt, eras and purchases.
- **catalog** owns upgrade definitions (full CRUD, editor page in the UI).

Details are in [`docs/spec.md`](docs/spec.md). `TODO(G)`: replace this with a diagram that matches the deployment.

## Run locally

Needs Docker (Docker Desktop on macOS/Windows). From a clean clone:
```bash
cp .env.example .env          # fake local values only
docker compose up --build
# UI: http://localhost:5173   progression: http://localhost:8001/health   catalog: http://localhost:8002/health
```
This starts two SQL Server 2022 containers (one per service), then both services. Each service creates its database on first start (`DB_AUTO_CREATE=true`, local only) and applies its migrations. The first start takes about a minute while SQL Server boots. `docker compose down -v` deletes the local data.

Give Docker at least 5 GB of memory (Settings → Resources): each SQL Server needs 2 GB. On Apple Silicon, turn on *Use Rosetta for x86_64/amd64 emulation* (Settings → General); SQL Server has no arm64 image and crashes under QEMU.

The UI is built once and served by nginx. For frontend work with hot reload, run only the backend in compose and Vite on your machine:
```bash
docker compose up --build progression catalog
cd frontend && npm install && npm run dev   # http://localhost:5173
```

## Run the tests

`TODO(F)`

## Reproduce the Azure setup

`TODO(A)`: the commands in `infrastructure/azure/provision.sh`, step by step, with no passwords.

## Deployment

`TODO(A)`: every merge to `main` runs CI → pushes `:<sha>` images to GHCR → deploys both Container Apps + the UI → waits for `/health` to return 200.

## Monitoring

`TODO(F)`: dashboard link, queries in `monitoring/`, SLO.

## Team

| Name | GitHub | Workstreams |
|---|---|---|
| TODO | @TODO | |

## Repository docs

- [`AGENTS.md`](AGENTS.md): working rules for humans and AI agents
- [`KICKOFF.md`](KICKOFF.md): the early context files at the root (temporary)
- [`plan.md`](plan.md): scope, work split, timeline
- [`game-design.md`](game-design.md): game concept, eras, upgrades, look and feel
- [`docs/spec.md`](docs/spec.md): API, game rules, data model, conventions
- [`docs/compliance-matrix.md`](docs/compliance-matrix.md): every requirement and its status
- [`docs/decisions.md`](docs/decisions.md), [`docs/data-model.md`](docs/data-model.md), [`docs/scrum/`](docs/scrum/), [`AI_USAGE.md`](AI_USAGE.md)
