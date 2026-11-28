#!/usr/bin/env bash
# Smoke test against the deployed services (#18, GA §5 credited extra).
# CD runs it after the health gate: create a save, store it again (which runs the save
# validator), read it back, and check catalog serves its definitions. Any failure exits
# non-zero and fails the run.
#
#   PROGRESSION_URL=https://… CATALOG_URL=https://… infrastructure/smoke/smoke-test.sh
#
# It works against docker compose too (http://localhost:8001 and :8002). Each run leaves
# one small save row behind; that is the price of testing the real write path. Every
# request says `X-Devolution-Smoke: 1`: progression then marks the new game's telemetry
# `smoke: true` so the playtest summary leaves it out. It changes nothing else.
set -euo pipefail

: "${PROGRESSION_URL:?Set PROGRESSION_URL}"
: "${CATALOG_URL:?Set CATALOG_URL}"
ATTEMPTS="${SMOKE_ATTEMPTS:-6}"     # a 503 while the database resumes is retried
RETRY_SECONDS="${SMOKE_RETRY_SECONDS:-10}"
BODY_FILE=$(mktemp)
trap 'rm -f "$BODY_FILE"' EXIT

# call METHOD URL EXPECTED_STATUS [JSON_BODY]: retries 502/503/504 and connection errors,
# prints the response body, and fails on any other status.
call() {
  local method="$1" url="$2" expected="$3" body="${4:-}" status
  for attempt in $(seq 1 "$ATTEMPTS"); do
    if [ -n "$body" ]; then
      status=$(curl --silent --show-error --max-time 15 --output "$BODY_FILE" --write-out '%{http_code}' \
        -X "$method" -H 'Content-Type: application/json' -H 'X-Devolution-Smoke: 1' \
        --data "$body" "$url" || true)
    else
      status=$(curl --silent --show-error --max-time 15 --output "$BODY_FILE" --write-out '%{http_code}' \
        -X "$method" -H 'X-Devolution-Smoke: 1' "$url" || true)
    fi
    if [ "$status" = "$expected" ]; then
      cat "$BODY_FILE"
      return 0
    fi
    case "$status" in
      000|502|503|504)
        echo "  $method $url → $status (attempt $attempt/$ATTEMPTS), retrying" >&2
        sleep "$RETRY_SECONDS" ;;
      *)
        echo "FAIL: $method $url → $status, expected $expected" >&2
        head -c 500 "$BODY_FILE" >&2; echo >&2
        return 1 ;;
    esac
  done
  echo "FAIL: $method $url never answered $expected" >&2
  return 1
}

# check JSON_DOCUMENT PYTHON_EXPRESSION MESSAGE: `d` is the parsed document.
check() {
  if ! python3 -c 'import json, sys; d = json.loads(sys.argv[1]); sys.exit(0 if eval(sys.argv[2]) else 1)' "$1" "$2"; then
    echo "FAIL: $3" >&2
    echo "$1" | head -c 500 >&2; echo >&2
    exit 1
  fi
  echo "ok: $3"
}

echo "Smoke test: progression=$PROGRESSION_URL catalog=$CATALOG_URL"

content=$(call GET "$CATALOG_URL/content" 200)
check "$content" 'isinstance(d["balance"], dict) and len(d["roles"]) > 0 and len(d["contracts"]) > 0' \
  "catalog serves the v3 content: balance, roles and contracts"

created=$(call POST "$PROGRESSION_URL/saves" 201)
check "$created" 'd["revision"] == 1 and d["save"]["id"] == d["id"] and d["save"]["day"] == 0' \
  "a new save starts on day 0 at revision 1"
save_id=$(python3 -c 'import json, sys; print(json.loads(sys.argv[1])["id"])' "$created")

# Storing the same save again is always a legal move: it runs the validator end to end.
put_body=$(python3 -c 'import json, sys; d = json.loads(sys.argv[1]); print(json.dumps({"revision": 1, "save": d["save"]}))' "$created")
# A PUT whose answer got lost may still have been stored (a retry then gets 409): read it back.
if ! stored=$(call PUT "$PROGRESSION_URL/saves/$save_id" 200 "$put_body"); then
  echo "  PUT didn't answer 200; checking whether it was stored anyway" >&2
  stored=$(call GET "$PROGRESSION_URL/saves/$save_id" 200)
fi
check "$stored" 'd["revision"] == 2' "the validator accepts an unchanged save"

state=$(call GET "$PROGRESSION_URL/saves/$save_id" 200)
check "$state" 'd["revision"] == 2 and d["save"]["id"] == d["id"]' "the save reads back at revision 2"

echo "Smoke test passed (save $save_id)."
