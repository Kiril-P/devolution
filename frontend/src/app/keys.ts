// What the Space key and the letter shortcuts do, wherever focus is.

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

/** The letter shortcuts: P pauses, H hides every window (Hide UI). */
export type Hotkey = "pause" | "hide";

const HOTKEYS: Record<string, Hotkey> = { KeyP: "pause", KeyH: "hide" };

/**
 * Which shortcut a key press is, or null. Ignored while typing, in a dialog or the bug
 * quiz, when held down, and with a modifier (Cmd+H hides the browser, Ctrl+P prints).
 */
export function hotkey(
  e: { code: string; repeat: boolean; metaKey: boolean; ctrlKey: boolean; altKey: boolean },
  o: { typing: boolean; quiz: boolean },
): Hotkey | null {
  if (o.typing || o.quiz || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return null;
  return HOTKEYS[e.code] ?? null;
}
