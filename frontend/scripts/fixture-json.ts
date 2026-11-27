// JSON for the generated test fixtures: compact, one list item per line, so a fixture
// stays small and a regenerated one diffs by item. JSON.parse reads it like any JSON.
export function fixtureJson(data: Record<string, unknown>): string {
  const entries = Object.entries(data).map(([key, value]) => {
    const body = Array.isArray(value)
      ? `[\n${value.map((item) => JSON.stringify(item)).join(",\n")}\n]`
      : JSON.stringify(value);
    return `${JSON.stringify(key)}: ${body}`;
  });
  return `{\n${entries.join(",\n")}\n}\n`;
}
