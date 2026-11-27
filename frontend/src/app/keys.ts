// What the Space key does, wherever focus is.

/**
 * pass: leave it to the browser (typing, or a button in an ordinary dialog).
 * block: swallow it, so it neither writes code nor presses a focused button.
 * write: write a line of code.
 */
export type SpaceAction = "pass" | "block" | "write";

export function spaceAction(o: { typing: boolean; quiz: boolean; cutscene: boolean }): SpaceAction {
  // The bug quiz opens with its first answer focused: Space would pick it.
  if (o.quiz) return "block";
  if (o.typing) return "pass";
  // Borja is talking: Space mashed for code must not skip his lines.
  if (o.cutscene) return "block";
  return "write";
}
