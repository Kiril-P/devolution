#!/usr/bin/env bash
set -euo pipefail

# One-time Azure setup. Run locally by the Azure owner after the professor has
# supplied the class/group identifiers and access to the IE subscription.
# Secrets must be exported in the shell; none are accepted as CLI arguments.

: "${AZURE_SUBSCRIPTION_ID:?Set AZURE_SUBSCRIPTION_ID}"
: "${CLASS_CODE:?Set CLASS_CODE, for example 3a}"
: "${GROUP_NUMBER:?Set GROUP_NUMBER, for example 3}"
: "${SQL_ADMIN_PASSWORD:?Set SQL_ADMIN_PASSWORD without committing it}"
: "${PROGRESSION_DB_PASSWORD:?Set PROGRESSION_DB_PASSWORD without committing it}"
: "${CATALOG_DB_PASSWORD:?Set CATALOG_DB_PASSWORD without committing it}"
: "${CATALOG_ADMIN_KEY:?Set CATALOG_ADMIN_KEY without committing it}"
: "${MY_IP:?Set MY_IP to the current public IP for contained-user setup}"

if ! command -v sqlcmd >/dev/null 2>&1; then
  echo "sqlcmd is required to create Azure SQL contained users." >&2
  exit 1
fi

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
PROGRESSION_DB_USER="progression_app"
CATALOG_DB_USER="catalog_app"
PROGRESSION_APP="${PREFIX}-progression"
CATALOG_APP="${PREFIX}-catalog"
UI_NAME="${PREFIX}-ui"
BOOTSTRAP_IMAGE="${BOOTSTRAP_IMAGE:-mcr.microsoft.com/azuredocs/containerapps-helloworld:latest}"

az account set --subscription "$AZURE_SUBSCRIPTION_ID"

az group show --name "$RESOURCE_GROUP" --output none

if ! az monitor log-analytics workspace show \
  --resource-group "$RESOURCE_GROUP" \
  --workspace-name "$LOG_WORKSPACE" \
  --output none 2>/dev/null; then
  az monitor log-analytics workspace create \
    --resource-group "$RESOURCE_GROUP" \
    --workspace-name "$LOG_WORKSPACE" \
    --location "$LOCATION" \
    --retention-time 30
fi

WORKSPACE_ID=$(az monitor log-analytics workspace show -g "$RESOURCE_GROUP" -n "$LOG_WORKSPACE" --query customerId -o tsv)
WORKSPACE_KEY=$(az monitor log-analytics workspace get-shared-keys -g "$RESOURCE_GROUP" -n "$LOG_WORKSPACE" --query primarySharedKey -o tsv)

if ! az containerapp env show \
  --name "$ACA_ENV" \
  --resource-group "$RESOURCE_GROUP" \
  --output none 2>/dev/null; then
  az containerapp env create \
    --name "$ACA_ENV" \
    --resource-group "$RESOURCE_GROUP" \
    --location "$LOCATION" \
    --logs-workspace-id "$WORKSPACE_ID" \
    --logs-workspace-key "$WORKSPACE_KEY"
fi

for server in "$PROGRESSION_SQL_SERVER" "$CATALOG_SQL_SERVER"; do
  if ! az sql server show \
    --name "$server" \
    --resource-group "$RESOURCE_GROUP" \
    --output none 2>/dev/null; then
    az sql server create \
      --name "$server" \
      --resource-group "$RESOURCE_GROUP" \
      --location "$LOCATION" \
      --admin-user "$SQL_ADMIN_USER" \
      --admin-password "$SQL_ADMIN_PASSWORD"
  else
    az sql server update \
      --name "$server" \
      --resource-group "$RESOURCE_GROUP" \
      --admin-password "$SQL_ADMIN_PASSWORD" \
      --output none
  fi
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
    --backup-storage-redundancy Local \
    --max-size 2GB
done

create_contained_user() {
  local server="$1"
  local database="$2"
  local app_user="$3"
  local app_password="$4"
  local setup_rule="ProvisioningClient"

  az sql server firewall-rule create \
    --resource-group "$RESOURCE_GROUP" \
    --server "$server" \
    --name "$setup_rule" \
    --start-ip-address "$MY_IP" \
    --end-ip-address "$MY_IP" \
    --output none

  local query="IF USER_ID('\$(app_user)') IS NULL
        CREATE USER [\$(app_user)] WITH PASSWORD = '\$(app_password)';
      ELSE
        ALTER USER [\$(app_user)] WITH PASSWORD = '\$(app_password)';
      ALTER ROLE db_ddladmin ADD MEMBER [\$(app_user)];
      ALTER ROLE db_datareader ADD MEMBER [\$(app_user)];
      ALTER ROLE db_datawriter ADD MEMBER [\$(app_user)];"
  local attempt
  for attempt in $(seq 1 12); do
    if SQLCMDPASSWORD="$SQL_ADMIN_PASSWORD" sqlcmd \
      -S "${server}.database.windows.net" \
      -d "$database" \
      -U "$SQL_ADMIN_USER" \
      -N -C -b \
      -v "app_user=$app_user" "app_password=$app_password" \
      -Q "$query"; then
      break
    fi
    if [[ "$attempt" -eq 12 ]]; then
      echo "Could not connect to $database after 6 minutes." >&2
      status=1
    else
      echo "Database $database is waking up; retrying in 30 seconds (attempt $attempt/12)." >&2
      sleep 30
      continue
    fi
    az sql server firewall-rule delete \
      --resource-group "$RESOURCE_GROUP" \
      --server "$server" \
      --name "$setup_rule" \
      --output none || true
    return "$status"
  done

  az sql server firewall-rule delete \
    --resource-group "$RESOURCE_GROUP" \
    --server "$server" \
    --name "$setup_rule" \
    --output none
}

create_contained_user "$PROGRESSION_SQL_SERVER" "$PROGRESSION_DB" \
  "$PROGRESSION_DB_USER" "$PROGRESSION_DB_PASSWORD"
create_contained_user "$CATALOG_SQL_SERVER" "$CATALOG_DB" \
  "$CATALOG_DB_USER" "$CATALOG_DB_PASSWORD"

if ! az staticwebapp show \
  --name "$UI_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --output none 2>/dev/null; then
  az staticwebapp create \
    --name "$UI_NAME" \
    --resource-group "$RESOURCE_GROUP" \
    --location "$LOCATION" \
    --sku Free
fi

CATALOG_DB_HOST="${CATALOG_SQL_SERVER}.database.windows.net"
PROGRESSION_DB_HOST="${PROGRESSION_SQL_SERVER}.database.windows.net"
UI_HOSTNAME=$(az staticwebapp show \
  --name "$UI_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query defaultHostname \
  --output tsv)
UI_ORIGIN="https://${UI_HOSTNAME}"

if ! az containerapp show \
  --name "$CATALOG_APP" \
  --resource-group "$RESOURCE_GROUP" \
  --output none 2>/dev/null; then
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
    --secrets db-password="$CATALOG_DB_PASSWORD" admin-key="$CATALOG_ADMIN_KEY" \
    --env-vars DB_HOST="$CATALOG_DB_HOST" DB_PORT=1433 DB_NAME="$CATALOG_DB" DB_USER="$CATALOG_DB_USER" DB_PASSWORD=secretref:db-password CORS_ORIGINS="$UI_ORIGIN" CATALOG_ADMIN_KEY=secretref:admin-key LOG_LEVEL=INFO
else
  az containerapp secret set \
    --name "$CATALOG_APP" \
    --resource-group "$RESOURCE_GROUP" \
    --secrets db-password="$CATALOG_DB_PASSWORD" admin-key="$CATALOG_ADMIN_KEY" \
    --output none
  az containerapp update \
    --name "$CATALOG_APP" \
    --resource-group "$RESOURCE_GROUP" \
    --set-env-vars DB_HOST="$CATALOG_DB_HOST" DB_PORT=1433 DB_NAME="$CATALOG_DB" DB_USER="$CATALOG_DB_USER" DB_PASSWORD=secretref:db-password CORS_ORIGINS="$UI_ORIGIN" CATALOG_ADMIN_KEY=secretref:admin-key LOG_LEVEL=INFO \
    --output none
fi

CATALOG_FQDN=$(az containerapp show -g "$RESOURCE_GROUP" -n "$CATALOG_APP" --query properties.configuration.ingress.fqdn -o tsv)
CATALOG_URL="https://${CATALOG_FQDN}"

if ! az containerapp show \
  --name "$PROGRESSION_APP" \
  --resource-group "$RESOURCE_GROUP" \
  --output none 2>/dev/null; then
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
    --secrets db-password="$PROGRESSION_DB_PASSWORD" \
    --env-vars DB_HOST="$PROGRESSION_DB_HOST" DB_PORT=1433 DB_NAME="$PROGRESSION_DB" DB_USER="$PROGRESSION_DB_USER" DB_PASSWORD=secretref:db-password CORS_ORIGINS="$UI_ORIGIN" CATALOG_URL="$CATALOG_URL" CATALOG_TIMEOUT_SECONDS=2 LOG_LEVEL=INFO
else
  az containerapp secret set \
    --name "$PROGRESSION_APP" \
    --resource-group "$RESOURCE_GROUP" \
    --secrets db-password="$PROGRESSION_DB_PASSWORD" \
    --output none
  az containerapp update \
    --name "$PROGRESSION_APP" \
    --resource-group "$RESOURCE_GROUP" \
    --set-env-vars DB_HOST="$PROGRESSION_DB_HOST" DB_PORT=1433 DB_NAME="$PROGRESSION_DB" DB_USER="$PROGRESSION_DB_USER" DB_PASSWORD=secretref:db-password CORS_ORIGINS="$UI_ORIGIN" CATALOG_URL="$CATALOG_URL" CATALOG_TIMEOUT_SECONDS=2 LOG_LEVEL=INFO \
    --output none
fi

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
  : "${GITHUB_OWNER_ID:?Set GITHUB_OWNER_ID from gh api repos/Kiril-P/devolution --jq .owner.id}"
  : "${GITHUB_REPOSITORY_ID:?Set GITHUB_REPOSITORY_ID from gh api repos/Kiril-P/devolution --jq .id}"

  ensure_federated_credential() {
    local credential_name="$1"
    local expected_subject="$2"
    local actual_subject
    actual_subject=$(az identity federated-credential show \
      --name "$credential_name" \
      --identity-name "$AZURE_IDENTITY_NAME" \
      --resource-group "$AZURE_IDENTITY_RESOURCE_GROUP" \
      --query subject \
      --output tsv 2>/dev/null || true)

    if [[ -n "$actual_subject" && "$actual_subject" != "$expected_subject" ]]; then
      echo "Federated credential $credential_name has subject $actual_subject, expected $expected_subject" >&2
      return 1
    fi
    if [[ -z "$actual_subject" ]]; then
      az identity federated-credential create \
        --name "$credential_name" \
        --identity-name "$AZURE_IDENTITY_NAME" \
        --resource-group "$AZURE_IDENTITY_RESOURCE_GROUP" \
        --issuer "https://token.actions.githubusercontent.com" \
        --subject "$expected_subject" \
        --audiences api://AzureADTokenExchange \
        --output none
    fi
  }

  ensure_federated_credential \
    "github-main" \
    "repo:${GITHUB_REPOSITORY}:ref:refs/heads/main"
  ensure_federated_credential \
    "github-main-ids" \
    "repo:${GITHUB_REPOSITORY%%/*}@${GITHUB_OWNER_ID}/${GITHUB_REPOSITORY##*/}@${GITHUB_REPOSITORY_ID}:ref:refs/heads/main"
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
