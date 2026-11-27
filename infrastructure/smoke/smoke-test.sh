#!/usr/bin/env bash
# Smoke test against the deployed services (#18, GA §5 credited extra).
# CD runs it after the health gate: create a game, write code, read it back, and check
# catalog serves its definitions. Any failure exits non-zero and fails the run.
#
#   PROGRESSION_URL=https://… CATALOG_URL=https://… infrastructure/smoke/smoke-test.sh
#
# It works against docker compose too (http://localhost:8001 and :8002). Each run leaves
# one small game row behind; that is the price of testing the real write path.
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
        -X "$method" -H 'Content-Type: application/json' --data "$body" "$url" || true)
    else
      status=$(curl --silent --show-error --max-time 15 --output "$BODY_FILE" --write-out '%{http_code}' \
        -X "$method" "$url" || true)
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

created=$(call POST "$PROGRESSION_URL/games" 201)
check "$created" 'd["stage"] == 1 and d["loc"] == 0 and isinstance(d["id"], str)' "new game starts at stage 1 with 0 LoC"
game_id=$(python3 -c 'import json, sys; print(json.loads(sys.argv[1])["id"])' "$created")

coded=$(call POST "$PROGRESSION_URL/games/$game_id/code" 200 '{"clicks": 5}')
check "$coded" 'd["loc"] >= 5 and d["cash"] > 0' "5 clicks wrote at least 5 LoC and billed cash"

state=$(call GET "$PROGRESSION_URL/games/$game_id" 200)
check "$state" 'd["total_loc_earned"] >= 5 and d["stage"] == 1' "the game reads back with its code"

echo "Smoke test passed (game $game_id)."
