"""Checks that queries.kql parses and the workbook has a panel per query.

Run: python3 -m unittest discover -s monitoring (CI job "monitoring checks").
"""

import json
import unittest
from pathlib import Path

import build_workbook as wb


class BuildWorkbookTest(unittest.TestCase):
    def test_every_query_in_the_file_parses(self):
        queries = wb.parse_queries(wb.QUERIES.read_text())
        titles = [q["title"] for q in queries]
        self.assertGreaterEqual(len(queries), 6)
        self.assertTrue(any(t.startswith("SLO") for t in titles))
        for q in queries:
            self.assertTrue(q["query"].startswith("ContainerAppConsoleLogs_CL"), q["title"])
            self.assertNotIn("//", q["query"], "comment lines are dropped")

    def test_comments_and_blank_queries(self):
        text = "// intro\n// @query A | table\n// note\nT\n| take 1\n\n// @query B | tiles\n"
        with self.assertRaises(ValueError):
            wb.parse_queries(text)
        self.assertEqual(
            wb.parse_queries(text.split("// @query B")[0]),
            [{"title": "A", "chart": "table", "query": "T\n| take 1"}],
        )

    def test_workbook_has_one_panel_per_query(self):
        out = wb.build("/subscriptions/x/workspaces/w", "westeurope")
        self.assertEqual(out["kind"], "shared")
        self.assertEqual(out["properties"]["sourceId"], "/subscriptions/x/workspaces/w")
        items = json.loads(out["properties"]["serializedData"])["items"]
        panels = [i for i in items if i["type"] == 3]
        self.assertEqual(len(panels), len(wb.parse_queries(wb.QUERIES.read_text())))
        self.assertEqual(
            panels[0]["content"]["crossComponentResources"], [out["properties"]["sourceId"]]
        )

    def test_name_is_stable_so_reruns_update_the_same_workbook(self):
        self.assertEqual(wb.WORKBOOK_NAME, "5b0e2183-4940-5ab9-a5e5-496953614f48")

    def test_bicep_creates_the_same_workbook(self):
        bicep = (Path(__file__).parents[1] / "infrastructure/azure/main.bicep").read_text()
        self.assertIn(f"var workbookName = '{wb.WORKBOOK_NAME}'", bicep)
        self.assertIn(f"'{wb.WORKSPACE_PLACEHOLDER}', logs.id", bicep)
        data = wb.build(wb.WORKSPACE_PLACEHOLDER, "")["properties"]["serializedData"]
        panels = [i for i in json.loads(data)["items"] if i["type"] == 3]
        self.assertEqual(
            panels[0]["content"]["crossComponentResources"], [wb.WORKSPACE_PLACEHOLDER]
        )


if __name__ == "__main__":
    unittest.main()
