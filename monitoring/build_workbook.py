"""Build the DEVOLUTION Azure Workbook from monitoring/queries.kql.

queries.kql is the only place the queries live; this turns each `// @query` block into a
workbook panel, so the dashboard and the file can't drift apart. provision.sh runs it and
creates the workbook with `az resource create`. Standard library only.

    python3 monitoring/build_workbook.py --source-id <workspace resource id> \
        --location westeurope > workbook.json
"""

import argparse
import json
import re
import uuid
from pathlib import Path

QUERIES = Path(__file__).with_name("queries.kql")
HEADER = re.compile(r"^// @query (?P<title>.+?) \| (?P<chart>table|timechart|barchart|tiles)$")
# Fixed, so running provision.sh again updates the same workbook instead of adding one.
WORKBOOK_NAME = str(uuid.uuid5(uuid.NAMESPACE_URL, "devolution/monitoring/workbook"))


def parse_queries(text: str) -> list[dict]:
    """Split queries.kql into [{title, chart, query}], dropping comment lines."""
    queries: list[dict] = []
    for line in text.splitlines():
        match = HEADER.match(line)
        if match:
            queries.append({**match.groupdict(), "lines": []})
        elif queries and not line.lstrip().startswith("//"):
            queries[-1]["lines"].append(line)
    result = []
    for q in queries:
        query = "\n".join(q["lines"]).strip()
        if not query:
            raise ValueError(f"empty query: {q['title']}")
        result.append({"title": q["title"], "chart": q["chart"], "query": query})
    return result


def panel(q: dict, source_id: str) -> dict:
    return {
        "type": 3,  # a query panel
        "name": q["title"],
        "content": {
            "version": "KqlItem/1.0",
            "title": q["title"],
            "query": q["query"],
            "size": 0,
            "queryType": 0,  # Log Analytics
            "resourceType": "microsoft.operationalinsights/workspaces",
            "crossComponentResources": [source_id],
            "visualization": q["chart"],
        },
    }


def build(source_id: str, location: str) -> dict:
    items = [
        {
            "type": 1,  # markdown
            "name": "intro",
            "content": {
                "json": "## DEVOLUTION\nRequests, errors and latency from the services' "
                "JSON request logs, and the SLO. Source: `monitoring/queries.kql`."
            },
        }
    ]
    items += [panel(q, source_id) for q in parse_queries(QUERIES.read_text())]
    serialized = {"version": "Notebook/1.0", "items": items, "isLocked": False}
    return {
        "name": WORKBOOK_NAME,
        "location": location,
        "kind": "shared",
        "properties": {
            "displayName": "DEVOLUTION",
            "category": "workbook",
            "sourceId": source_id,
            "serializedData": json.dumps(serialized),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source-id", help="Log Analytics workspace resource id")
    parser.add_argument("--location")
    parser.add_argument("--print-name", action="store_true", help="print the workbook name")
    args = parser.parse_args()
    if args.print_name:
        print(WORKBOOK_NAME)
    elif args.source_id and args.location:
        print(json.dumps(build(args.source_id, args.location), indent=2))
    else:
        parser.error("--source-id and --location are required")


if __name__ == "__main__":
    main()
