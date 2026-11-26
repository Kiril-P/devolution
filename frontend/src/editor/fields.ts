import type { Resource } from "./client";

/** One input on the edit form. Values are kept as strings while typing. */
export interface Field {
  name: string;
  label: string;
  kind: "text" | "longtext" | "number" | "select";
  options?: string[];
  /** Empty input is sent as null (max_quantity, target_tier). */
  nullable?: boolean;
  hint?: string;
}

export type FormValues = Record<string, string>;
type Row = Record<string, unknown>;

const STAGES = ["1", "2", "3", "4", "5"];

// The same fields and order as spec §5's Stage, Tier and Upgrade.
export const FIELDS: Record<Resource, Field[]> = {
  tiers: [
    { name: "id", label: "Id", kind: "text", hint: "a-z, 0-9 and -" },
    { name: "name", label: "Name", kind: "text" },
    { name: "description", label: "Description", kind: "longtext" },
    { name: "display_order", label: "Display order", kind: "number" },
    { name: "unlock_stage", label: "Unlock stage", kind: "select", options: STAGES },
    { name: "home_stage", label: "Home stage", kind: "select", options: STAGES },
    { name: "base_cost", label: "Base cost ($)", kind: "number" },
    { name: "cost_growth", label: "Cost growth", kind: "number", hint: "1.0-3.0" },
    { name: "lps", label: "LoC / s", kind: "number" },
    { name: "wage", label: "Wage ($/s)", kind: "number" },
    { name: "global_mult", label: "Global mult", kind: "number", hint: "1 = none" },
    {
      name: "max_quantity",
      label: "Max quantity",
      kind: "number",
      nullable: true,
      hint: "empty = no limit",
    },
  ],
  upgrades: [
    { name: "id", label: "Id", kind: "text", hint: "a-z, 0-9 and -" },
    { name: "name", label: "Name", kind: "text" },
    { name: "description", label: "Description", kind: "longtext" },
    {
      name: "category",
      label: "Category",
      kind: "select",
      options: ["hardware", "management", "tech"],
    },
    { name: "required_stage", label: "Required stage", kind: "select", options: STAGES },
    { name: "cost_loc", label: "Cost (LoC)", kind: "number" },
    {
      name: "effect",
      label: "Effect",
      kind: "select",
      options: ["click_add", "click_mult", "tier_mult", "billing_mult", "wage_mult", "remote_add"],
    },
    {
      name: "target_tier",
      label: "Target tier",
      kind: "text",
      nullable: true,
      hint: "tier_mult only; empty = all",
    },
    { name: "value", label: "Value", kind: "number" },
    { name: "display_order", label: "Display order", kind: "number" },
  ],
  stages: [
    { name: "name", label: "Name", kind: "text" },
    { name: "description", label: "Description", kind: "longtext" },
    { name: "cost", label: "Cost ($)", kind: "number", hint: "stage 1 is always 0" },
  ],
};

/** The key in the URL: `number` for stages, `id` for the rest. */
export function rowKey(resource: Resource, row: Row): string {
  return String(resource === "stages" ? row.number : row.id);
}

export function blankForm(resource: Resource): FormValues {
  const values: FormValues = {};
  for (const f of FIELDS[resource]) values[f.name] = f.options?.[0] ?? "";
  if (resource === "tiers") Object.assign(values, { cost_growth: "1.15", global_mult: "1" });
  if (resource !== "stages") values.display_order = "0";
  return values;
}

export function toForm(resource: Resource, row: Row): FormValues {
  const values: FormValues = {};
  for (const f of FIELDS[resource]) {
    const v = row[f.name];
    values[f.name] = v === null || v === undefined ? "" : String(v);
  }
  return values;
}

/**
 * Turn the form into a request body. Numbers are parsed here but not range-checked:
 * the API owns the rules and its 422 message is shown next to the field.
 * `id` is left out of PUT bodies (spec §5: "Tier without id").
 */
export function toBody(resource: Resource, values: FormValues, forCreate: boolean): Row {
  const body: Row = {};
  for (const f of FIELDS[resource]) {
    if (f.name === "id" && !forCreate) continue;
    const raw = (values[f.name] ?? "").trim();
    if (f.nullable && raw === "") body[f.name] = null;
    else if (f.kind === "number" || (f.kind === "select" && /stage$/.test(f.name)))
      body[f.name] = raw === "" ? null : Number(raw);
    else body[f.name] = f.kind === "text" || f.kind === "select" ? raw : values[f.name];
  }
  return body;
}

/**
 * Which field an API error message is about, so it can be shown next to that input.
 * Messages name the field (`cost_growth must be ...`, `Invalid request: body.lps ...`).
 * The longest match wins, so `base_cost` isn't mistaken for `cost`.
 */
export function fieldForMessage(resource: Resource, message: string): string | null {
  const names = FIELDS[resource].map((f) => f.name).sort((a, b) => b.length - a.length);
  for (const name of names) {
    if (new RegExp(`(^|[^a-z_])${name}([^a-z_]|$)`).test(message)) return name;
  }
  return null;
}
