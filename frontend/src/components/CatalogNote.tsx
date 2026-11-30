/**
 * Catalog unreachable (spec §6): the game keeps playing on the saved definitions while
 * useTycoon asks catalog again in the background, so this is a quiet line in the corner,
 * not a toast. It goes away as soon as catalog answers.
 */
export function CatalogNote({ offline }: { offline: boolean }) {
  if (!offline) return null;
  return (
    <p className="offline-note offline-note--corner" role="status">
      Catalog offline: using saved definitions.
    </p>
  );
}
