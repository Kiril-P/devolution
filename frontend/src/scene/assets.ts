// Every PNG under src/assets, keyed by its path below assets/ ("stages/1.png").
// Art that doesn't exist yet returns undefined, and the scene draws a labelled box
// of the right size instead (spec §9: code never waits for art).

const files = import.meta.glob<string>("../assets/**/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});

const byPath: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.replace("../assets/", ""), url]),
);

export function asset(path: string): string | undefined {
  return byPath[path];
}

export const stageBackground = (stage: number) => asset(`stages/${stage}.png`);
export const station = (tierId: string) => asset(`tiers/${tierId}/station.png`);
export const sheet = (tierId: string) => asset(`tiers/${tierId}/sheet.png`);
export const portrait = (tierId: string) => asset(`portraits/${tierId}.png`);
export const founderDesk = () => asset("founder/desk.png");
export const founderSheet = () => asset("founder/sheet.png");
