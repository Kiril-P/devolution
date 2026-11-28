// What the Space key does, wherever focus is.

/**
 * pass: leave it to the browser (typing in a text field).
 * block: swallow it, so it neither writes code nor presses a focused button.
 * write: write a line of code.
 */
export type SpaceAction = "pass" | "block" | "write";

export function spaceAction(o: { typing: boolean; quiz: boolean }): SpaceAction {
  // The bug quiz opens with its first answer focused: Space would pick it.
  if (o.quiz) return "block";
  if (o.typing) return "pass";
  // Everywhere else Space writes code, also while Borja talks or a dialog is open:
  // the handler swallows the key, so it never presses a focused button or skips a line.
  return "write";
}

/** Text fields keep Space for typing; buttons, ranges, checkboxes and the rest don't. */
const TEXT_INPUTS = new Set(["text", "search", "email", "url", "tel", "password", "number"]);

export function isTextEntry(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type || "text");
  return el instanceof HTMLElement && el.isContentEditable === true;
}
