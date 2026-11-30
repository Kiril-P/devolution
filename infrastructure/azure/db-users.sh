#!/usr/bin/env bash
set -euo pipefail

# Creates the contained database users progression_app and catalog_app, each with
# access to its own database only. Bicep can't reach inside SQL, so both provision.sh
# and the Bicep path (main.bicep) run this after the databases exist. It opens MY_IP on
# each SQL firewall for the step and closes it again. Secrets come from the shell only.

: "${CLASS_CODE:?Set CLASS_CODE, for example 3a}"
: "${GROUP_NUMBER:?Set GROUP_NUMBER, for example 3}"
: "${SQL_ADMIN_PASSWORD:?Set SQL_ADMIN_PASSWORD without committing it}"
: "${PROGRESSION_DB_PASSWORD:?Set PROGRESSION_DB_PASSWORD without committing it}"
: "${CATALOG_DB_PASSWORD:?Set CATALOG_DB_PASSWORD without committing it}"
: "${MY_IP:?Set MY_IP to the current public IP for contained-user setup}"

if ! command -v sqlcmd >/dev/null 2>&1; then
  echo "sqlcmd is required to create Azure SQL contained users." >&2
  exit 1
fi

if [[ -n "${AZURE_SUBSCRIPTION_ID:-}" ]]; then
  az account set --subscription "$AZURE_SUBSCRIPTION_ID"
fi

PREFIX="sdd-${CLASS_CODE}-g${GROUP_NUMBER}"
RESOURCE_GROUP="rg-${PREFIX}"
SQL_ADMIN_USER="${SQL_ADMIN_USER:-devolutionadmin}"
PROGRESSION_SQL_SERVER="${PREFIX}-progression-sql"
CATALOG_SQL_SERVER="${PREFIX}-catalog-sql"
PROGRESSION_DB="${PREFIX}-progression-db"
CATALOG_DB="${PREFIX}-catalog-db"
PROGRESSION_DB_USER="progression_app"
CATALOG_DB_USER="catalog_app"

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
