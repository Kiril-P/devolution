// Writes the default v3 definitions (src/game/content.ts) as JSON, for catalog's seed
// migration and the services' test fixtures. Run: node scripts/export-content.ts <out.json>
import { writeFileSync } from "node:fs";
import { DEFAULT_CONTENT } from "../src/game/content.ts";
import { fixtureJson } from "./fixture-json.ts";

const out = process.argv[2];
if (!out) throw new Error("usage: node scripts/export-content.ts <out.json>");
writeFileSync(out, fixtureJson({ ...DEFAULT_CONTENT }));
console.log(`wrote ${out}`);
