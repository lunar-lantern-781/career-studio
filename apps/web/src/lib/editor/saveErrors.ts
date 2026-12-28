import type { Issue } from "../types";
import { CHECK_THIS, toIssues, type FormIssue } from "../formErrors";
import type { Doc } from "./document";
import { SECTION_DEFS } from "./sections";

export const CONTACT_LABELS: Record<string, string> = {
  fullName: "Full name",
  email: "Email",
  phone: "Phone",
  location: "Location",
  linkedin: "LinkedIn",
  portfolio: "Website or portfolio",
};

/** Where a section, entry and field of the resume sit on screen, in the words the editor uses. */
function place(doc: Doc, sectionId: string | null | undefined, entryId: string | null | undefined, field: string | null | undefined) {
  if (!sectionId) {
    const key = field ?? "";
    return CONTACT_LABELS[key] ? { label: CONTACT_LABELS[key]!, id: `contact-${key}` } : { label: "This resume", id: null };
  }
  const section = doc.content.sections.find((s) => s.id === sectionId);
  if (!section) return { label: "This resume", id: null };
  const def = SECTION_DEFS[section.type];
  const title = section.title.trim() || def.defaultTitle;
  const index = entryId ? section.entries.findIndex((e) => e.id === entryId) : -1;
  const entry = index >= 0 ? section.entries[index] : undefined;
  const box = def.fields.find((f) => f.key === field);
  const noun = def.singleEntry || index < 0 ? "" : `${def.entryNoun} ${index + 1}, `;
  if (entry && box) {
    const usable = box.kind !== "checkbox" && box.kind !== "employment";
    return { label: `${title}, ${noun}${box.label.toLowerCase()}`, id: usable ? `${entry.id}-${box.key}` : null };
  }
  if (!entry && def.singleEntry && field === "text") return { label: title, id: `${section.id}-text` };
  return { label: `${title}${entry ? `, ${def.entryNoun} ${index + 1}` : ""}`, id: entry ? null : `${section.id}-title` };
}

/** A path like content.sections[2].entries[0].fields.employer, as the editor's own place for it. */
function placeOfPath(doc: Doc, path: string) {
  const contact = /^content\.contact\.(\w+)$/.exec(path);
  if (contact) return place(doc, null, null, contact[1]);
  const field = /^content\.sections\[(\d+)\]\.entries\[(\d+)\]\.fields\.(\w+)$/.exec(path);
  if (field) {
    const s = doc.content.sections[Number(field[1])];
    return place(doc, s?.id, s?.entries[Number(field[2])]?.id, field[3]);
  }
  const bullet = /^content\.sections\[(\d+)\]\.entries\[(\d+)\]\.bullets\[(\d+)\]\.text$/.exec(path);
  if (bullet) {
    const s = doc.content.sections[Number(bullet[1])];
    const e = s?.entries[Number(bullet[2])];
    const b = e?.bullets[Number(bullet[3])];
    const where = place(doc, s?.id, e?.id, null);
    return { label: `${where.label}, point ${Number(bullet[3]) + 1}`, id: b?.id ?? null };
  }
  const title = /^content\.sections\[(\d+)\]\.title$/.exec(path);
  if (title) return place(doc, doc.content.sections[Number(title[1])]?.id, null, null);
  if (path === "name") return { label: "Name of this resume", id: "resume-edit-name" };
  return null;
}

/**
 * What stopped a save, as lines that name the place in the resume and link to its box. The server's `issues` (which carry the
 * section, entry and field) come first; its `errors` (keyed by path in the saved content) follow.
 */
export function describeSaveErrors(doc: Doc, errors: Record<string, string[]>, issues: Issue[]): FormIssue[] {
  const lines: FormIssue[] = [];
  for (const i of issues) {
    if (i.severity !== "error") continue;
    const at = place(doc, i.sectionId, i.entryId, i.field);
    lines.push({ ...at, message: i.message });
  }
  for (const [key, messages] of Object.entries(errors)) {
    const at = placeOfPath(doc, key);
    if (at) lines.push({ ...at, message: messages.join(" ").trim() || CHECK_THIS });
    else lines.push(...toIssues({ [key]: messages }));
  }
  return lines;
}
