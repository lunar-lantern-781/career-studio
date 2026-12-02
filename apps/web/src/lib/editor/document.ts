import { newId } from "../format";
import type { Contact, Entry, ResumeContent, ResumeDesign, Section, SectionType } from "../types";
import { SECTION_DEFS } from "./sections";

/** Everything the editor edits and autosaves as one snapshot. */
export interface Doc {
  name: string;
  content: ResumeContent;
  design: ResumeDesign;
}

// All operations are pure: they return a new Doc and share untouched structure,
// which keeps undo history cheap and React updates precise.

const withContent = (doc: Doc, content: Partial<ResumeContent>): Doc => ({ ...doc, content: { ...doc.content, ...content } });

const mapSection = (doc: Doc, sectionId: string, fn: (s: Section) => Section): Doc =>
  withContent(doc, { sections: doc.content.sections.map((s) => (s.id === sectionId ? fn(s) : s)) });

const mapEntry = (doc: Doc, sectionId: string, entryId: string, fn: (e: Entry) => Entry): Doc =>
  mapSection(doc, sectionId, (s) => ({ ...s, entries: s.entries.map((e) => (e.id === entryId ? fn(e) : e)) }));

export function move<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return [...list];
  const clamped = Math.max(0, Math.min(list.length - 1, to));
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(clamped, 0, item as T);
  return copy;
}

/** Section IDs in presentation order: design order first, anything unlisted appended (same rule as the server). */
export function sectionOrder(doc: Doc): string[] {
  const present = new Set(doc.content.sections.map((s) => s.id));
  const seen = new Set<string>();
  const order: string[] = [];
  for (const id of doc.design.sectionOrder) if (present.has(id) && !seen.has(id)) (seen.add(id), order.push(id));
  for (const s of doc.content.sections) if (!seen.has(s.id)) (seen.add(s.id), order.push(s.id));
  return order;
}

export function orderedSections(doc: Doc): Section[] {
  const byId = new Map(doc.content.sections.map((s) => [s.id, s]));
  return sectionOrder(doc).map((id) => byId.get(id)!);
}

export const setName = (doc: Doc, name: string): Doc => ({ ...doc, name });

export const setContact = (doc: Doc, key: keyof Contact, value: string): Doc =>
  withContent(doc, { contact: { ...doc.content.contact, [key]: value } });

export const setDesign = (doc: Doc, patch: Partial<ResumeDesign>): Doc => ({ ...doc, design: { ...doc.design, ...patch } });

// ---- Sections ----

export function addSection(doc: Doc, type: SectionType): { doc: Doc; sectionId: string } {
  const section: Section = { id: newId("sec"), type, title: SECTION_DEFS[type].defaultTitle, visible: true, entries: [] };
  const next = withContent(doc, { sections: [...doc.content.sections, section] });
  return { doc: setDesign(next, { sectionOrder: [...sectionOrder(doc), section.id] }), sectionId: section.id };
}

export function removeSection(doc: Doc, sectionId: string): Doc {
  const next = withContent(doc, { sections: doc.content.sections.filter((s) => s.id !== sectionId) });
  return setDesign(next, { sectionOrder: sectionOrder(next) });
}

export function moveSection(doc: Doc, sectionId: string, toIndex: number): Doc {
  const order = sectionOrder(doc);
  return setDesign(doc, { sectionOrder: move(order, order.indexOf(sectionId), toIndex) });
}

export const setSectionTitle = (doc: Doc, sectionId: string, title: string): Doc =>
  mapSection(doc, sectionId, (s) => ({ ...s, title }));

export const setSectionVisible = (doc: Doc, sectionId: string, visible: boolean): Doc =>
  mapSection(doc, sectionId, (s) => ({ ...s, visible }));

/** Section types that can still be added (single-instance types only once). */
export function addableSectionTypes(doc: Doc): SectionType[] {
  const present = new Set(doc.content.sections.map((s) => s.type));
  return (Object.keys(SECTION_DEFS) as SectionType[]).filter((t) => !SECTION_DEFS[t].singleInstance || !present.has(t));
}

// ---- Entries ----

export function addEntry(doc: Doc, sectionId: string): { doc: Doc; entryId: string } {
  const entry: Entry = { id: newId("ent"), fields: {}, bullets: [] };
  return { doc: mapSection(doc, sectionId, (s) => ({ ...s, entries: [...s.entries, entry] })), entryId: entry.id };
}

export const removeEntry = (doc: Doc, sectionId: string, entryId: string): Doc =>
  mapSection(doc, sectionId, (s) => ({ ...s, entries: s.entries.filter((e) => e.id !== entryId) }));

export const moveEntry = (doc: Doc, sectionId: string, entryId: string, toIndex: number): Doc =>
  mapSection(doc, sectionId, (s) => ({
    ...s,
    entries: move(
      s.entries,
      s.entries.findIndex((e) => e.id === entryId),
      toIndex,
    ),
  }));

export function setField(doc: Doc, sectionId: string, entryId: string, key: string, value: string): Doc {
  return mapEntry(doc, sectionId, entryId, (e) => {
    const fields = { ...e.fields };
    if (value === "") delete fields[key];
    else fields[key] = value;
    // A current role has no end month (spec p.5).
    if (key === "current" && value === "true") delete fields.end;
    return { ...e, fields };
  });
}

/**
 * Sets the single field of a single-entry section (summary), creating the entry on first input
 * and removing it again when emptied so "empty" stays truly empty.
 */
export function setSingleEntryField(doc: Doc, sectionId: string, key: string, value: string): Doc {
  const section = doc.content.sections.find((s) => s.id === sectionId);
  if (!section) return doc;
  const existing = section.entries[0];
  if (!existing) {
    if (value === "") return doc;
    const entry: Entry = { id: newId("ent"), fields: { [key]: value }, bullets: [] };
    return mapSection(doc, sectionId, (s) => ({ ...s, entries: [entry] }));
  }
  return setField(doc, sectionId, existing.id, key, value);
}

export function isEntryPopulated(entry: Entry): boolean {
  return (
    Object.entries(entry.fields).some(([k, v]) => k !== "current" && v.trim() !== "") ||
    entry.bullets.some((b) => b.text.trim() !== "")
  );
}

export const isSectionPopulated = (section: Section): boolean => section.entries.some(isEntryPopulated);

// ---- Bullets ----

export function addBullet(doc: Doc, sectionId: string, entryId: string, text = "", afterBulletId?: string): { doc: Doc; bulletId: string } {
  const bullet = { id: newId("b"), text };
  const next = mapEntry(doc, sectionId, entryId, (e) => {
    const index = afterBulletId ? e.bullets.findIndex((b) => b.id === afterBulletId) : -1;
    const bullets = [...e.bullets];
    bullets.splice(index >= 0 ? index + 1 : bullets.length, 0, bullet);
    return { ...e, bullets };
  });
  return { doc: next, bulletId: bullet.id };
}

export const setBullet = (doc: Doc, sectionId: string, entryId: string, bulletId: string, text: string): Doc =>
  mapEntry(doc, sectionId, entryId, (e) => ({ ...e, bullets: e.bullets.map((b) => (b.id === bulletId ? { ...b, text } : b)) }));

export const removeBullet = (doc: Doc, sectionId: string, entryId: string, bulletId: string): Doc =>
  mapEntry(doc, sectionId, entryId, (e) => ({ ...e, bullets: e.bullets.filter((b) => b.id !== bulletId) }));

export const moveBullet = (doc: Doc, sectionId: string, entryId: string, bulletId: string, toIndex: number): Doc =>
  mapEntry(doc, sectionId, entryId, (e) => ({
    ...e,
    bullets: move(
      e.bullets,
      e.bullets.findIndex((b) => b.id === bulletId),
      toIndex,
    ),
  }));

/** Structural equality for snapshots (plain JSON data). */
export function sameDoc(a: Doc, b: Doc): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The snapshot as it should be saved: text trimmed at the ends, points left blank taken out, and entries with
 * nothing in them dropped, so a half-started row does not become an empty line in the resume.
 */
export function cleanForSave(doc: Doc): Doc {
  const sections = doc.content.sections.map((s) => ({
    ...s,
    title: s.title.trim(),
    entries: s.entries
      .map((e) => ({
        ...e,
        fields: Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, v.trim()] as const).filter(([, v]) => v !== "")),
        bullets: e.bullets.map((b) => ({ ...b, text: b.text.trim() })).filter((b) => b.text !== ""),
      }))
      .filter(isEntryPopulated),
  }));
  const contact = Object.fromEntries(Object.entries(doc.content.contact).map(([k, v]) => [k, (v ?? "").trim()])) as unknown as Contact;
  return { ...doc, name: doc.name.trim(), content: { ...doc.content, contact, sections } };
}

