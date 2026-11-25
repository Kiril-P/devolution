"""In-memory stand-in for SqlCatalogRepo, with the same methods and ordering."""

import copy

ORDER = {
    "tiers": lambda r: (r["display_order"], r["id"]),
    "upgrades": lambda r: (r["required_stage"], r["display_order"], r["id"]),
}


class FakeCatalogRepo:
    def __init__(self, stages=(), tiers=(), upgrades=()) -> None:
        self.stages = {s["number"]: dict(s) for s in stages}
        self.rows = {
            "tiers": {t["id"]: dict(t) for t in tiers},
            "upgrades": {u["id"]: dict(u) for u in upgrades},
        }

    def list_stages(self):
        return [copy.copy(self.stages[n]) for n in sorted(self.stages)]

    def get_stage(self, number):
        return copy.copy(self.stages.get(number))

    def update_stage(self, number, data):
        if number not in self.stages:
            return False
        self.stages[number] = {"number": number, **data}
        return True

    def list_items(self, table):
        return sorted((dict(r) for r in self.rows[table].values()), key=ORDER[table])

    def get_item(self, table, item_id):
        return copy.copy(self.rows[table].get(item_id))

    def create_item(self, table, data):
        if data["id"] in self.rows[table]:
            return False
        self.rows[table][data["id"]] = dict(data)
        return True

    def update_item(self, table, item_id, data):
        if item_id not in self.rows[table]:
            return False
        self.rows[table][item_id] = dict(data)
        return True

    def delete_item(self, table, item_id):
        return self.rows[table].pop(item_id, None) is not None
