# Leaked-secret procedure

What to do when a secret ends up somewhere it shouldn't: a commit, a PR, an issue, a log, a chat or a screenshot. The repository is public, so treat any secret pushed to GitHub as known to everyone, even if it was deleted a minute later.

**Rotate first, clean up second.** Removing a secret from git history doesn't make it safe again; only a new value does.

## Guard rails that are already on

- Secret scanning and push protection are enabled for the repository (Settings → Code security, checked on 2026-11-29, #63). Push protection blocks a push that contains a recognised token; an alert appears under Security → Secret scanning.
- `.env` is gitignored and only `.env.example` (fake local values) is tracked.
- CD logs in to Azure with OIDC (a federated credential on the managed identity), so there is no Azure password or service-principal secret to leak.
- Each service reads its database password and the catalog admin key from Container Apps secrets (`secretref:`), never from a file in the image.

## 1. Report it

Tell the team in the group chat straight away: what leaked, where, and when. Whoever has Azure access does the rotation. Don't post the secret itself again.

## 2. Rotate the secret

The names below follow `infrastructure/azure/provision.sh` and `db-users.sh`: `PREFIX=sdd-<class>-g<group>`, resource group `rg-$PREFIX`. Generate new values with something like `openssl rand -base64 32` and keep them only in your shell or a password manager.

A Container Apps secret change does **not** restart the running app. After `az containerapp secret set`, restart the active revision so the new value is read:

```bash
az containerapp revision restart -g "rg-$PREFIX" -n <app> \
  --revision "$(az containerapp show -g "rg-$PREFIX" -n <app> --query properties.latestRevisionName -o tsv)"
```

| Secret | Where it lives | How to rotate |
| --- | --- | --- |
| Catalog admin key (`CATALOG_ADMIN_KEY`) | Container Apps secret `admin-key` on `$PREFIX-catalog` | `az containerapp secret set -g "rg-$PREFIX" -n "$PREFIX-catalog" --secrets admin-key="$NEW_KEY"`, then restart the catalog revision. Give the new key to the people who use the editor; the old key in their browser's `sessionStorage` stops working. |
| Database password of `progression_app` or `catalog_app` | Contained user in its own database, and Container Apps secret `db-password` on that service | Either re-run `infrastructure/azure/db-users.sh` with the new password exported (it runs `ALTER USER` and handles the firewall), or by hand: 1. Open your IP on that SQL server's firewall (`az sql server firewall-rule create ... --name ProvisioningClient`). 2. `sqlcmd -S <server>.database.windows.net -d <database> -U devolutionadmin -N -C -Q "ALTER USER [progression_app] WITH PASSWORD = '<new>'"` (or `catalog_app`). 3. `az containerapp secret set ... --secrets db-password="<new>"` on the same service, then restart its revision. 4. Delete the firewall rule again. The service is down between steps 2 and 3, so do them together. |
| SQL admin password (`SQL_ADMIN_PASSWORD`) | Both SQL servers; not used by the apps | `az sql server update -g "rg-$PREFIX" -n "$PREFIX-progression-sql" --admin-password "<new>"`, and the same for `$PREFIX-catalog-sql`. Nothing else needs to change. |
| Static Web Apps deployment token (`AZURE_STATIC_WEB_APPS_API_TOKEN`) | GitHub Actions secret, used by CD | `az staticwebapp secrets reset-api-key -g "rg-$PREFIX" -n "$PREFIX-ui"`, read the new token with `az staticwebapp secrets list`, and save it with `gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN`. Re-run CD to check it. |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, app names and URLs | GitHub Actions secrets | These are identifiers, not credentials: OIDC only accepts tokens for `main` of this repository. Nothing to rotate. If the federated credential itself looks misused, delete it on the managed identity and re-run that step of `provision.sh`. |
| A member's personal token (GitHub PAT, Azure login) | That member's machine | The owner revokes it in GitHub or Azure settings and makes a new one. |

`provision.sh` is idempotent and can also rotate everything at once (on an existing setup it runs `az sql server update`, `db-users.sh` and `az containerapp secret set`), but it needs all four secrets exported, so the targeted commands above are usually quicker. Restart both revisions afterwards.

## 3. Check

- The game and the editor still work on the live URL, and both `/health` endpoints return 200.
- The old value is refused (for example, the editor with the old admin key gets 401).
- Look in Log Analytics for requests that used the old value while it was valid, such as catalog writes you didn't make.

## 4. Clean up the history

Only after the secret is rotated:

1. Remove the value from every commit with [`git filter-repo`](https://github.com/newren/git-filter-repo): put the leaked value in a file `replacements.txt` as `<value>==>REMOVED`, run `git filter-repo --replace-text replacements.txt` in a fresh clone, then force-push the affected branches. Agree on this in the group chat first: everyone has to re-clone afterwards, and open PRs need rebasing.
2. If the secret appeared in an issue, a PR description or a comment, edit it out there too. GitHub keeps old PR refs and cached views, so ask GitHub Support to purge them if the secret was sensitive.
3. Close the secret scanning alert as **Revoked**.
4. Add a line to the current sprint file in `docs/scrum/` (what leaked, how long it was valid, what was rotated) so the incident is on record.
