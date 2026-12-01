import type { Doc } from "./document";

/**
 * Local recovery copy of unsaved edits (M08: "failed save retains draft").
 * Written while the editor has unsaved changes and removed once the server acknowledges them.
 */
export interface Draft {
  doc: Doc;
  /** Revision the edits were based on — used to warn when the server has moved on since. */
  baseRevisionId: string;
  savedAt: string;
}

const key = (resumeId: string) => `careerstudio:draft:${resumeId}`;

export function writeDraft(storage: Storage | undefined, resumeId: string, draft: Draft): void {
  try {
    storage?.setItem(key(resumeId), JSON.stringify(draft));
  } catch {
    // Storage full or unavailable (private mode): recovery is best-effort and must never break editing.
  }
}

export function readDraft(storage: Storage | undefined, resumeId: string): Draft | null {
  try {
    const raw = storage?.getItem(key(resumeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    if (!parsed.doc?.content?.sections || !parsed.doc.design || typeof parsed.baseRevisionId !== "string") return null;
    return parsed as Draft;
  } catch {
    return null;
  }
}

export function clearDraft(storage: Storage | undefined, resumeId: string): void {
  try {
    storage?.removeItem(key(resumeId));
  } catch {
    /* best-effort */
  }
}
