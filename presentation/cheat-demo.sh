#!/usr/bin/env bash
# Live demo for "Beyond CRUD": start a new game on the real progression API,
# then try to save it with a billion dollars. The server checks the save and refuses it.
#   bash presentation/cheat-demo.sh
set -euo pipefail
P=https://sdd-3a-g1-progression.whiteglacier-f8185d5d.westeurope.azurecontainerapps.io

echo "1) New game:  POST /saves"
created=$(curl -s --max-time 60 -X POST "$P/saves")
id=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["id"])' "$created")
python3 -c 'import json,sys; s=json.loads(sys.argv[1])["save"]; print("   day", s["day"], ", cash $" + format(s["cash"], ","))' "$created"

echo
echo "2) Cheat:     PUT /saves/$id  with cash = \$1,000,000,000"
body=$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]); s=d["save"]; s["cash"]=1_000_000_000; print(json.dumps({"revision":1,"save":s}))' "$created")
out=$(curl -s --max-time 60 -w '\n%{http_code}' -X PUT -H 'Content-Type: application/json' --data "$body" "$P/saves/$id")
code=${out##*$'\n'}
python3 -c '
import json,sys
d=json.loads(sys.argv[1]); print("   HTTP", sys.argv[2], d.get("error"))
for p in d.get("problems",[]): print("   -", p)' "${out%$'\n'*}" "$code"
