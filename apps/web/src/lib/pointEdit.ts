import type { ChangeType, TailoringChange } from "./jobs";

/** The kinds of change whose wording the person may change in place: a reworded point, a new point, a reworded summary. */
export const EDITABLE: readonly ChangeType[] = ["rewrite_bullet", "add_bullet", "rewrite_summary"];

/** The limits the server applies to a point and to the summary. */
export const POINT_LIMIT = 1000;
export const SUMMARY_LIMIT = 4000;

export const isEditable = (c: Pick<TailoringChange, "type">) => EDITABLE.includes(c.type);
export const limitFor = (c: Pick<TailoringChange, "type">) => (c.type === "rewrite_summary" ? SUMMARY_LIMIT : POINT_LIMIT);

/** Cleaned the way the server cleans it: a point is one line (line breaks become spaces); the summary keeps its line breaks. Trimmed. */
export function cleanWording(text: string, c: Pick<TailoringChange, "type">): string {
  // eslint-disable-next-line no-control-regex
  const noControl = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  return (c.type === "rewrite_summary" ? noControl : noControl.replace(/\s*[\r\n]+\s*/g, " ")).trim();
}

/** Why a wording cannot be saved, in plain words, or null. */
export function wordingProblem(text: string, c: Pick<TailoringChange, "type">): string | null {
  const clean = cleanWording(text, c);
  if (clean.length === 0) return "Write the wording, or choose Cancel to keep the suggestion.";
  const limit = limitFor(c);
  if (clean.length > limit) return `This is ${clean.length - limit} characters too long: ${c.type === "rewrite_summary" ? "the summary" : "a point"} can be ${limit.toLocaleString("en-US")} characters.`;
  return null;
}

/** Whether to show the counter: from nine tenths of the limit. */
export const nearLimit = (length: number, c: Pick<TailoringChange, "type">) => length >= limitFor(c) * 0.9;

/**
 * What to send with Create: the person's own wording for the changes that are ticked and editable (never for one left out), and only where it
 * differs from the suggestion. Nothing is sent for the rest.
 */
export function editsToSend(changes: readonly TailoringChange[], edits: Record<string, string>, selected: readonly string[]): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const c of changes) {
    const text = edits[c.id];
    if (text !== undefined && isEditable(c) && selected.includes(c.id) && text !== c.after) out[c.id] = text;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
