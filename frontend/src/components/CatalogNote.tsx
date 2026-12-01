/**
 * Catalog unreachable (spec §6): the game keeps playing on the saved definitions while
 * useTycoon asks catalog again in the background, so this is a quiet line in the corner,
 * not a toast. It goes away as soon as catalog answers.
 */
export function CatalogNote({ offline, waking = false }: { offline: boolean; waking?: boolean }) {
  if (!offline) return null;
  return (
    <p className="offline-note offline-note--corner" role="status">
      {waking
        ? "Catalog waking up: using saved definitions. Purchases stay enabled."
        : "Catalog offline: using saved definitions."}
    </p>
  );
}
