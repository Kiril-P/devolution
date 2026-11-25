#!/usr/bin/env bash
set -euo pipefail

# One-time Azure setup. Run locally by the Azure owner after the professor has
# supplied the class/group identifiers and access to the IE subscription.
# Secrets must be exported in the shell; none are accepted as CLI arguments.

: "${AZURE_SUBSCRIPTION_ID:?Set AZURE_SUBSCRIPTION_ID}"
: "${CLASS_CODE:?Set CLASS_CODE, for example 3a}"
: "${GROUP_NUMBER:?Set GROUP_NUMBER, for example 3}"
: "${SQL_ADMIN_PASSWORD:?Set SQL_ADMIN_PASSWORD without committing it}"
: "${CATALOG_ADMIN_KEY:?Set CATALOG_ADMIN_KEY without committing it}"

PREFIX="sdd-${CLASS_CODE}-g${GROUP_NUMBER}"
RESOURCE_GROUP="rg-${PREFIX}"
LOCATION="${AZURE_LOCATION:-westeurope}"
SQL_ADMIN_USER="${SQL_ADMIN_USER:-devolutionadmin}"
LOG_WORKSPACE="${PREFIX}-logs"
ACA_ENV="${PREFIX}-aca"
PROGRESSION_SQL_SERVER="${PREFIX}-progression-sql"
CATALOG_SQL_SERVER="${PREFIX}-catalog-sql"
PROGRESSION_DB="${PREFIX}-progression-db"
CATALOG_DB="${PREFIX}-catalog-db"
PROGRESSION_APP="${PREFIX}-progression"
CATALOG_APP="${PREFIX}-catalog"
UI_NAME="${PREFIX}-ui"
BOOTSTRAP_IMAGE="${BOOTSTRAP_IMAGE:-mcr.microsoft.com/azuredocs/containerapps-helloworld:latest}"

az account set --subscription "$AZURE_SUBSCRIPTION_ID"

az group show --name "$RESOURCE_GROUP" --output none

az monitor log-analytics workspace create \
  --resource-group "$RESOURCE_GROUP" \
  --workspace-name "$LOG_WORKSPACE" \
  --location "$LOCATION" \
  --retention-time 30

WORKSPACE_ID=$(az monitor log-analytics workspace show -g "$RESOURCE_GROUP" -n "$LOG_WORKSPACE" --query customerId -o tsv)
WORKSPACE_KEY=$(az monitor log-analytics workspace get-shared-keys -g "$RESOURCE_GROUP" -n "$LOG_WORKSPACE" --query primarySharedKey -o tsv)

az containerapp env create \
  --name "$ACA_ENV" \
  --resource-group "$RESOURCE_GROUP" \
  --location "$LOCATION" \
  --logs-workspace-id "$WORKSPACE_ID" \
  --logs-workspace-key "$WORKSPACE_KEY"

for server in "$PROGRESSION_SQL_SERVER" "$CATALOG_SQL_SERVER"; do
  az sql server create \
    --name "$server" \
    --resource-group "$RESOURCE_GROUP" \
    --location "$LOCATION" \
    --admin-user "$SQL_ADMIN_USER" \
    --admin-password "$SQL_ADMIN_PASSWORD"
  az sql server firewall-rule create \
    --resource-group "$RESOURCE_GROUP" \
    --server "$server" \
    --name AllowAzureServices \
    --start-ip-address 0.0.0.0 \
    --end-ip-address 0.0.0.0
done

for pair in "$PROGRESSION_SQL_SERVER:$PROGRESSION_DB" "$CATALOG_SQL_SERVER:$CATALOG_DB"; do
  server="${pair%%:*}"
  database="${pair##*:}"
  az sql db create \
    --resource-group "$RESOURCE_GROUP" \
    --server "$server" \
    --name "$database" \
    --edition GeneralPurpose \
    --compute-model Serverless \
    --family Gen5 \
    --capacity 1 \
    --min-capacity 0.5 \
    --auto-pause-delay 15 \
    --max-size 2GB
done

az staticwebapp create \
  --name "$UI_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --location "$LOCATION" \
  --sku Free

CATALOG_DB_HOST="${CATALOG_SQL_SERVER}.database.windows.net"
PROGRESSION_DB_HOST="${PROGRESSION_SQL_SERVER}.database.windows.net"
UI_HOSTNAME=$(az staticwebapp show \
  --name "$UI_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query defaultHostname \
  --output tsv)
UI_ORIGIN="https://${UI_HOSTNAME}"

az containerapp create \
  --name "$CATALOG_APP" \
  --resource-group "$RESOURCE_GROUP" \
  --environment "$ACA_ENV" \
  --image "$BOOTSTRAP_IMAGE" \
  --target-port 8000 \
  --ingress external \
  --min-replicas 0 \
  --max-replicas 1 \
  --cpu 0.5 \
  --memory 1.0Gi \
  --secrets db-password="$SQL_ADMIN_PASSWORD" admin-key="$CATALOG_ADMIN_KEY" \
  --env-vars DB_HOST="$CATALOG_DB_HOST" DB_PORT=1433 DB_NAME="$CATALOG_DB" DB_USER="$SQL_ADMIN_USER" DB_PASSWORD=secretref:db-password CORS_ORIGINS="$UI_ORIGIN" CATALOG_ADMIN_KEY=secretref:admin-key LOG_LEVEL=INFO

CATALOG_FQDN=$(az containerapp show -g "$RESOURCE_GROUP" -n "$CATALOG_APP" --query properties.configuration.ingress.fqdn -o tsv)
CATALOG_URL="https://${CATALOG_FQDN}"

az containerapp create \
  --name "$PROGRESSION_APP" \
  --resource-group "$RESOURCE_GROUP" \
  --environment "$ACA_ENV" \
  --image "$BOOTSTRAP_IMAGE" \
  --target-port 8000 \
  --ingress external \
  --min-replicas 0 \
  --max-replicas 1 \
  --cpu 0.5 \
  --memory 1.0Gi \
  --secrets db-password="$SQL_ADMIN_PASSWORD" \
  --env-vars DB_HOST="$PROGRESSION_DB_HOST" DB_PORT=1433 DB_NAME="$PROGRESSION_DB" DB_USER="$SQL_ADMIN_USER" DB_PASSWORD=secretref:db-password CORS_ORIGINS="$UI_ORIGIN" CATALOG_URL="$CATALOG_URL" CATALOG_TIMEOUT_SECONDS=2 LOG_LEVEL=INFO

# Monitoring dashboard (GA §6, ADR-5): an Azure Workbook built from monitoring/queries.kql.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE_RESOURCE_ID=$(az monitor log-analytics workspace show -g "$RESOURCE_GROUP" -n "$LOG_WORKSPACE" --query id -o tsv)
WORKBOOK_FILE=$(mktemp)
python3 "$REPO_ROOT/monitoring/build_workbook.py" \
  --source-id "$WORKSPACE_RESOURCE_ID" \
  --location "$LOCATION" > "$WORKBOOK_FILE"
az resource create \
  --resource-group "$RESOURCE_GROUP" \
  --resource-type microsoft.insights/workbooks \
  --name "$(python3 "$REPO_ROOT/monitoring/build_workbook.py" --print-name)" \
  --is-full-object \
  --properties "@$WORKBOOK_FILE" \
  --output none
rm -f "$WORKBOOK_FILE"

if [[ -n "${AZURE_IDENTITY_NAME:-}" && -n "${AZURE_IDENTITY_RESOURCE_GROUP:-}" && -n "${GITHUB_REPOSITORY:-}" ]]; then
  az identity federated-credential create \
    --name "github-main" \
    --identity-name "$AZURE_IDENTITY_NAME" \
    --resource-group "$AZURE_IDENTITY_RESOURCE_GROUP" \
    --issuer "https://token.actions.githubusercontent.com" \
    --subject "repo:${GITHUB_REPOSITORY}:ref:refs/heads/main" \
    --audiences api://AzureADTokenExchange
fi

cat <<EOF
Provisioned the shared Azure resources.

Resource group: $RESOURCE_GROUP
Container Apps environment: $ACA_ENV
Progression SQL: $PROGRESSION_SQL_SERVER / $PROGRESSION_DB
Catalog SQL: $CATALOG_SQL_SERVER / $CATALOG_DB
Progression app: $PROGRESSION_APP
Catalog app: $CATALOG_APP
Static Web App: $UI_NAME
Monitoring workbook: DEVOLUTION (Azure portal → Monitor → Workbooks, resource group $RESOURCE_GROUP)

Set these GitHub secrets for CD:
AZURE_RESOURCE_GROUP=$RESOURCE_GROUP
AZURE_PROGRESSION_APP=$PROGRESSION_APP
AZURE_CATALOG_APP=$CATALOG_APP
AZURE_PROGRESSION_URL=https://$(az containerapp show -g "$RESOURCE_GROUP" -n "$PROGRESSION_APP" --query properties.configuration.ingress.fqdn -o tsv)
AZURE_CATALOG_URL=$CATALOG_URL
AZURE_STATIC_WEB_APPS_API_TOKEN=(retrieve it with 'az staticwebapp secrets list')

Do not put SQL_ADMIN_PASSWORD or any admin key in the repository.
EOF
