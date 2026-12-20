# DEVOLUTION

It’s January 2000. You have $2,000, a basement office and a cat. Rosa’s Bakery needs a website. So far the cat has written zero lines of code.

**[Play the standalone edition on itch.io](https://kirilp.itch.io/devolution)** · [Open the Azure course build](https://witty-sea-05c0b2903.3.azurestaticapps.net) · [Run locally](#run-locally) · [Architecture](#architecture) · [Team](#team)

![A lone developer writes code in a basement. The studio grows into a team with a wall of monitors, a launch plan and a monthly payroll.](docs/media/studio.gif)

The GIF and screenshot show the standalone edition. This repo contains the **Azure course build**. The browser runs the simulation, and two FastAPI services manage game content and validate saves.

## From your first contract to your first hire

1. Open **Contracts** and take the bakery job. It needs 200 lines of code and has one bug.
2. Press **Space** or click the desk to write code. Choose **Fix bug** to open a timed quiz. Pick the line that works, then press **Deliver** when the site is ready.
3. Spend your first payment on a **Mechanical Keyboard** in **Upgrades**. Finish two more contracts to unlock **Team**. An intern can keep writing code while you fix bugs, but now you owe wages on the first of every month.

![A bug in the bakery project opens a timed quiz asking which Java expression runs without throwing.](docs/media/bug-quiz.png)

Contracts pay once. Your own apps can pay for months, until interest fades or a rival launches. A few decades later you might have an orbital office full of AI writing code nobody reads.

[Game design](docs/game-design-v3.md) · [Simulation](frontend/src/game/tycoon.ts) · [Save validation](services/progression/app/domain/saves.py) · [Run the tests](#run-the-tests)

## Azure course build

| Part | URL |
|---|---|
| Game (Static Web Apps) | https://witty-sea-05c0b2903.3.azurestaticapps.net |
| progression API | https://sdd-3a-g1-progression.whiteglacier-f8185d5d.westeurope.azurecontainerapps.io |
| catalog API | https://sdd-3a-g1-catalog.whiteglacier-f8185d5d.westeurope.azurecontainerapps.io |

The Container Apps scale to zero when idle, so the first request after a quiet spell can take up to about a minute (see #58).

### Azure group configuration

The IE group deployment uses prefix `sdd-3a-g1` in `rg-sdd-3a-g1`, in `westeurope`.
The existing managed identity is `sdd-3a-g1-github` (client ID
`c850b643-115b-41c9-bcdf-8383b47c8c82`). CD authenticates with GitHub OIDC; no
Azure password or client secret belongs in the repository.

## Architecture

**Runtime** (what a player's browser talks to):

```mermaid
flowchart LR
  USER(("Browser"))
  subgraph AZ["Azure: rg-sdd-3a-g1, westeurope"]
    SWA["Static Web Apps<br/>React build + config.js"]
    subgraph ACA["Container Apps environment (each app scales 0 to 1)"]
      PROG["progression<br/>FastAPI"]
      CAT["catalog<br/>FastAPI"]
    end
    PDB[("progression DB<br/>Azure SQL serverless")]
    CDB[("catalog DB<br/>Azure SQL serverless")]
    LOGS[("Log Analytics<br/>+ Workbook DEVOLUTION")]
  end
  USER -->|"loads the UI"| SWA
  USER -->|"saves every 10 s, CORS: UI origin only"| PROG
  USER -->|"GET /content; writes need X-Admin-Key"| CAT
  PROG -->|"GET /content, cached 60 s, 2 s timeout"| CAT
  PROG --> PDB
  CAT --> CDB
  PROG -.->|"JSON request logs"| LOGS
  CAT -.->|"JSON request logs"| LOGS
```

- The **browser** runs the game rules (`frontend/src/game/`) and sends its save every 10 s.
- **progression** stores one save per game and checks every save it receives against the rules: no conjured cash, code, staff, upgrades or time (`services/progression/app/domain/saves.py`).
- **catalog** owns every definition: roles, offices, upgrades, genres, topics, platforms, features, contracts, rivals, events, quiz questions and balance numbers (full CRUD, editor page in the UI).

**Pipeline** (how a change gets there):

```mermaid
flowchart LR
  PR["Pull request"] --> CI["CI: lint, format,<br/>tests + 70% coverage,<br/>audits, Bandit, image build"]
  CI -->|"review + approval"| MAIN["merge to main"]
  MAIN --> CD1["CD: re-run CI"]
  CD1 --> CD2["push :sha images<br/>to GHCR"]
  CD2 --> CD3["OIDC login,<br/>update both Container Apps,<br/>deploy UI to Static Web Apps"]
  CD3 --> CD4["wait for both /health = 200<br/>(migrations run on startup)"]
  CD4 --> CD5["smoke test:<br/>catalog content, new save,<br/>read it back"]
  CD5 --> CD6["tag v0.N and<br/>a GitHub release"]
```

- The two services only talk over HTTP: progression reads the definitions from catalog to check saves. If catalog is down, it falls back to the last copy it read (or the built-in defaults) and the game keeps working.
- Each service applies its own migrations on startup, before `/health` reports ready.
- Locally, `docker compose` runs the same shape: two SQL Server 2022 containers instead of Azure SQL, and nginx instead of Static Web Apps.

Details are in [`docs/spec.md`](docs/spec.md), the data model in [`docs/data-model.md`](docs/data-model.md), and why it is split this way in [`docs/decisions.md`](docs/decisions.md).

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

Use Python 3.12 and Node 22, as in CI. Run each block from the repository root.

```bash
(
  set -e
  for service in progression catalog; do
    (
      cd "services/$service"
      python3.12 -m venv .venv
      source .venv/bin/activate
      python -m pip install -r requirements-dev.txt
      ruff check .
      ruff format --check .
      pytest --cov=app/domain --cov-fail-under=70
    )
  done
)
```

```bash
cd frontend
npm ci
npm run lint && npm run format:check
npm run coverage && npm run build
```

The [progression SQL tests](services/progression/tests/test_saves_sql.py) need a SQL Server (`TEST_DB_HOST` and friends); without one they are skipped. CI starts a throwaway SQL Server 2022 container for them. To check the whole stack end to end, start compose and run the smoke test (see [Deployment](#deployment)).

The CI workflow runs on pull requests and non-main branch pushes, and is callable by CD before deployment. It installs each service's locked development requirements, runs Ruff, pytest with 70% domain coverage per service, frontend lint/format/tests/build, Python dependency audits, and Bandit SAST. The production npm dependency audit is blocking; a full npm audit also runs as a report because the current Vite/Vitest development toolchain has advisories that do not ship in the UI image. CI also builds both backend images. Bandit is the enforced SAST check; CodeQL is not enabled because repository code scanning is disabled.

## Reproduce the Azure setup

The one-time resource setup is [`infrastructure/azure/provision.sh`](infrastructure/azure/provision.sh). It is run once, by hand, by the Azure owner; after that only CD changes Azure. It expects the resource group `rg-sdd-<class>-g<N>` and the managed identity `sdd-<class>-g<N>-github` to exist already (the course provides both).

1. Install the Azure CLI and `sqlcmd`, then `az login --tenant <IE tenant>`.
2. Export the inputs in your shell. Never put the passwords in a file in the repository. If one leaks anyway, follow [`docs/leaked-secret.md`](docs/leaked-secret.md).
   ```bash
   export AZURE_SUBSCRIPTION_ID=...  CLASS_CODE=3a  GROUP_NUMBER=1
   export SQL_ADMIN_PASSWORD=...  PROGRESSION_DB_PASSWORD=...  CATALOG_DB_PASSWORD=...
   export CATALOG_ADMIN_KEY=...   MY_IP=$(curl -s https://api.ipify.org)
   export GITHUB_OWNER_ID=$(gh api repos/Kiril-P/devolution --jq .owner.id)
   export GITHUB_REPOSITORY_ID=$(gh api repos/Kiril-P/devolution --jq .id)
   ```
3. Run `infrastructure/azure/provision.sh`. It creates the Log Analytics workspace, the Container Apps environment, two SQL servers with one serverless database each, exactly two Container Apps, one Static Web App and the monitoring workbook. It adds the OIDC federated credential for `main` to the managed identity. It creates the contained users `progression_app` and `catalog_app`, each with access to its own database only, opening `MY_IP` on the SQL firewall for that step and closing it again afterwards. The Container Apps start on a bootstrap placeholder image; CD replaces it with the SHA-tagged GHCR images.
4. Add these GitHub Actions secrets in the repository settings (never in a committed file): `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_PROGRESSION_APP`, `AZURE_CATALOG_APP`, `AZURE_PROGRESSION_URL`, `AZURE_CATALOG_URL`, and `AZURE_STATIC_WEB_APPS_API_TOKEN`.
5. Merge to `main` (or re-run CD). On the very first deployment the image pull can fail because the GHCR packages don't exist until the first push. Following the group guide, make both packages public after that failed pull, then re-run the failed job. Later deployments pull without registry credentials.

### The same setup as Bicep

[`infrastructure/azure/main.bicep`](infrastructure/azure/main.bicep) describes the resources `provision.sh` creates (#69): the Log Analytics workspace, the Container Apps environment, the two SQL servers with their serverless databases and firewall rule, the two Container Apps with their secrets and settings, the Static Web App and the DEVOLUTION workbook. [`main.bicepparam`](infrastructure/azure/main.bicepparam) reads the same shell variables as step 2, so no password goes in a file. CI builds and lints both files on every PR.

Bicep can't do three things, so they stay as before:
- the contained database users (they are created inside SQL): [`db-users.sh`](infrastructure/azure/db-users.sh), which `provision.sh` also runs;
- the OIDC federated credential, which lives in the identity's own resource group: `provision.sh`;
- the GitHub secrets (step 4). The deployment prints their values as outputs.

**New group.** With the variables from step 2 exported:

```bash
export WORKBOOK_SERIALIZED_DATA=$(python3 monitoring/build_workbook.py --serialized-data)
az deployment group create -g "rg-sdd-$CLASS_CODE-g$GROUP_NUMBER" \
  --parameters infrastructure/azure/main.bicepparam
infrastructure/azure/db-users.sh
```

**Check it against the live group (read only).** `what-if` lists what a deployment would change without changing anything. Pass the images CD last deployed, because CD owns them:

```bash
RG="rg-sdd-$CLASS_CODE-g$GROUP_NUMBER"; P="sdd-$CLASS_CODE-g$GROUP_NUMBER"
export PROGRESSION_IMAGE=$(az containerapp show -g "$RG" -n "$P-progression" --query "properties.template.containers[0].image" -o tsv)
export CATALOG_IMAGE=$(az containerapp show -g "$RG" -n "$P-catalog" --query "properties.template.containers[0].image" -o tsv)
export APP_BUILD=$(az containerapp show -g "$RG" -n "$P-progression" --query "properties.template.containers[0].env[?name=='APP_BUILD'].value | [0]" -o tsv)
export WORKBOOK_SERIALIZED_DATA=$(python3 monitoring/build_workbook.py --serialized-data)
az deployment group what-if -g "$RG" --parameters infrastructure/azure/main.bicepparam
```

Don't run `create` against the live group: Azure is changed only by CD, and a deployment without the current images would put both apps back on the placeholder image.

Last check, on 2026-11-30 against images `3b99392`: the workspace, SQL servers, databases and firewall rules show no change. The two apps, the environment and the Static Web App only show expected noise:
- values Bicep builds from other resources (SQL host, UI origin, catalog URL, workspace id), which what-if can't resolve before a deployment;
- read-only or default fields Azure fills in (`runningStatus`, `exposedPort`, `stableInboundIP`);
- the GitHub repository link stored on the Static Web App, which Bicep leaves out.

The image, scale, CPU, memory, environment variables (and their order) and workload profile all match. The DEVOLUTION workbook showed as "to create" because it had never been created; it was created the same day with the workbook step of `provision.sh` (`build_workbook.py` and `az resource create`).

## Deployment

Every merge to `main` re-runs the reusable CI workflow, pushes `:<sha>` images to GHCR, updates both Container Apps, deploys the UI to Static Web Apps, and waits for both `/health` endpoints to return 200. Container App updates retry twice with short backoff for transient Azure control-plane failures; a third failure fails CD so the release is not tagged. Migrations run during service startup before the health endpoint becomes ready. CD requires the GitHub OIDC secrets listed above; it does not store Azure credentials in the repository. The live URLs are at the top of this file. Since 2026-11-25 21:05 UTC every CD run on `main` has been green, with two exceptions. On 2026-11-27 at 23:50 UTC GitHub Actions refused to start jobs because of a billing limit on the account, so CD run 51 failed before deploying anything, and some merges in the next hours got no CD run of their own. The repository was made public on 2026-11-28 to get Actions running again, and the next green CD run (16:48 UTC that day) deployed everything merged in between. On 2026-12-01 at 11:53 UTC the run for `11881ea` ([run 46640818771](https://github.com/Kiril-P/devolution/actions/runs/46640818771)) failed while updating the progression Container App, because Azure Resource Manager answered with a transient 503 ([#172](https://github.com/Kiril-P/devolution/issues/172)); the next run, four minutes later, deployed the same code and everything after it. The retries above come from that failure.

If an update still fails, inspect the failed step before changing application code or secrets. An Azure Resource Manager `503 Service Unavailable` response containing an HTML page, followed by an Azure CLI JSON decoding error, indicates a transient Azure control-plane outage; wait for Azure to recover and use **Re-run failed jobs** on the same CD run. If the retries and rerun continue to fail, check Azure service health and the Container App resource before escalating.

After the health gate, [`infrastructure/smoke/smoke-test.sh`](infrastructure/smoke/smoke-test.sh)
fetches the catalog, creates a save, submits it for validation and reads it back at revision 2.
A failed check fails the CD run. Each run leaves one small save in the production database.
To run the same check against local Compose services:
`PROGRESSION_URL=http://localhost:8001 CATALOG_URL=http://localhost:8002 infrastructure/smoke/smoke-test.sh`.

When the whole deploy job passed (health gate and smoke test included), the `release` job tags the deployed commit with the next `v0.N` and creates a GitHub release whose notes list the PRs merged since the previous one, so the latest release is what is live. A failed deploy creates no tag, and re-running an already tagged deploy keeps its tag.

## Monitoring

Each service writes one JSON line per request to stdout (`svc`, `method`, `path`, `route`, `status`, `duration_ms`; never bodies or headers). The Container Apps environment sends stdout to the Log Analytics workspace `<prefix>-logs`, table `ContainerAppConsoleLogs_CL`.

- **Queries:** [`monitoring/queries.kql`](monitoring/queries.kql): request count, error rate (5xx %), errors by route and status, and p50/p95 latency per service and route, plus the SLO. Paste any of them into the workspace's *Logs* blade.
- **Dashboard:** the Azure Workbook **DEVOLUTION** in the group resource group (Azure portal → Monitor → Workbooks). `provision.sh` creates it from `queries.kql` with [`monitoring/build_workbook.py`](monitoring/build_workbook.py), so the file and the dashboard can't drift apart. CI checks that the file still builds. It was created in `rg-sdd-3a-g1` on 30 Nov 2026, with `provision.sh`'s workbook step.
- **SLO:** over a rolling 7 days, **99% of `GET /saves/{save_id}` answer in under 500 ms**. It is measured on the `route` field by the "SLO" query, which shows `met` or `missed`. `/health` is left out of the error rate, latency and SLO, because CD and the cold-start polling hit it while the database is still waking up.

## Team

The [GitHub Project](https://github.com/users/Kiril-P/projects/4) tracks the team's work. Sprint records are in [`docs/scrum/`](docs/scrum/).

| Name    | GitHub                                           | Workstreams and recorded contributions |
| ------- | ------------------------------------------------ | ----------- |
| Kiril   | [Kiril-P](https://github.com/Kiril-P)            | B progression, C catalog, D game screen, E editor, G docs |
| Nicolas | [nicolas-gls](https://github.com/nicolas-gls)    | A Azure + CD, F CI |
| Declan  | [Declamski](https://github.com/Declamski)        | D game screen, F CI + monitoring |
| Georgy  | [G-Lifshitz](https://github.com/G-Lifshitz)      | C catalog, E editor |
| Rodrigo Blanco | [RdrgBlnc](https://github.com/RdrgBlnc)          | Rebalanced upfront app revenue ([#147](https://github.com/Kiril-P/devolution/pull/147)). Merged the backend UI integration ([#57](https://github.com/Kiril-P/devolution/pull/57)) and telemetry build attribution ([#140](https://github.com/Kiril-P/devolution/pull/140)) |
| Will    | [kaspersen-will](https://github.com/kaspersen-will) | B progression, D game screen, E editor |

## Repository docs

- [`AGENTS.md`](AGENTS.md): working rules for humans and AI agents
- [`docs/game-design-v3.md`](docs/game-design-v3.md): studio tycoon mechanics and creative direction
- [`docs/spec.md`](docs/spec.md): API, game rules, data model, conventions
- [`docs/compliance-matrix.md`](docs/compliance-matrix.md): every requirement and its status
- [`docs/decisions.md`](docs/decisions.md), [`docs/data-model.md`](docs/data-model.md), [`docs/scrum/`](docs/scrum/), [`AI_USAGE.md`](AI_USAGE.md)
