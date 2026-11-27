"""In-memory stand-in for SqlCatalogRepo, with the same methods and ordering."""

import copy
import json
from pathlib import Path

from app.domain.catalog import BALANCE_ID, LIST_KINDS, display_order

FIXTURE = Path(__file__).parent / "fixtures" / "content.json"


def load_fixture() -> dict:
    """The default content exported from frontend/src/game/content.ts."""
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def fixture_rows(content: dict | None = None) -> list[dict]:
    """The rows 0004_v3_seed.sql inserts, as {kind, id, data, display_order}."""
    content = content or load_fixture()
    rows = [{"kind": "balance", "id": BALANCE_ID, "data": content["balance"], "display_order": 0}]
    for kind, key in LIST_KINDS.items():
        for index, item in enumerate(content[key]):
            order = display_order(item, index * 10)
            rows.append({"kind": kind, "id": item["id"], "data": item, "display_order": order})
    return rows


class FakeCatalogRepo:
    def __init__(self, rows=()) -> None:
        self.rows = {(r["kind"], r["id"]): copy.deepcopy(r) for r in rows}

    def _sorted(self, rows):
        return [
            copy.deepcopy(r)
            for r in sorted(rows, key=lambda r: (r["kind"], r["display_order"], r["id"]))
        ]

    def list_rows(self, kind=None):
        return self._sorted(r for r in self.rows.values() if kind is None or r["kind"] == kind)

    def get_row(self, kind, item_id):
        return copy.deepcopy(self.rows.get((kind, item_id)))

    def create_row(self, kind, item_id, data, order):
        if (kind, item_id) in self.rows:
            return False
        self.rows[(kind, item_id)] = {
            "kind": kind,
            "id": item_id,
            "data": copy.deepcopy(data),
            "display_order": order,
        }
        return True

    def update_row(self, kind, item_id, data, order):
        """`order` None keeps the row's display_order, like UPDATE_KEEP_ORDER."""
        row = self.rows.get((kind, item_id))
        if row is None:
            return False
        row["data"] = copy.deepcopy(data)
        if order is not None:
            row["display_order"] = order
        return True

    def delete_row(self, kind, item_id):
        return self.rows.pop((kind, item_id), None) is not None
