import { describe, expect, it } from "vitest";
import type { ResumeDesign } from "../types";
import * as d from "./document";
import { type Doc } from "./document";
import { clearAllDrafts, clearDraft, readDraft, writeDraft } from "./draft";
import { COALESCE_MS, HISTORY_LIMIT, canRedo, canUndo, createHistory, record, redo, undo } from "./history";
import { formatMonthInput, parseMonthInput } from "./sections";

const design: ResumeDesign = {
  templateId: "compact-ats", templateVersion: 1, paperSize: "letter", fontFamily: "Arial", bodyPt: 9, headingPt: 10,
  marginsIn: 0.6, lineSpacing: 1, paragraphSpacingPt: 2, sectionOrder: ["s-sum", "s-skl", "s-exp"], accentColor: "#000000", pageTarget: 2,
};

const base = (): Doc => ({
  name: "Test",
  content: {
    schemaVersion: 1,
    contact: { fullName: "", email: "", phone: "", location: "", linkedin: "", portfolio: "" },
    sections: [
      { id: "s-sum", type: "summary", title: "Summary", visible: true, entries: [] },
      { id: "s-skl", type: "skills", title: "Skills", visible: true, entries: [] },
      { id: "s-exp", type: "experience", title: "Experience", visible: true, entries: [] },
    ],
  },
  design,
});

describe("document operations", () => {
  it("never mutate the input", () => {
    const doc = base();
    const frozen = JSON.stringify(doc);
    const { doc: withEntry, entryId } = d.addEntry(doc, "s-exp");
    d.setField(withEntry, "s-exp", entryId, "title", "Engineer");
    d.moveSection(doc, "s-exp", 0);
    d.removeSection(doc, "s-skl");
    expect(JSON.stringify(doc)).toBe(frozen);
  });

  it("edits contact and name", () => {
    const doc = d.setName(d.setContact(base(), "fullName", "Avery Example"), "Renamed");
    expect(doc.content.contact.fullName).toBe("Avery Example");
    expect(doc.name).toBe("Renamed");
  });

  it("adds, edits, reorders and removes entries with stable ids", () => {
    let doc = base();
    const a = d.addEntry(doc, "s-exp");
    const b = d.addEntry(a.doc, "s-exp");
    doc = d.setField(b.doc, "s-exp", a.entryId, "title", "First");
    doc = d.setField(doc, "s-exp", b.entryId, "title", "Second");
    expect(a.entryId).not.toBe(b.entryId);

    doc = d.moveEntry(doc, "s-exp", b.entryId, 0);
    expect(doc.content.sections[2]!.entries.map((e) => e.fields.title)).toEqual(["Second", "First"]);
    expect(doc.content.sections[2]!.entries.map((e) => e.id)).toEqual([b.entryId, a.entryId]);

    doc = d.removeEntry(doc, "s-exp", b.entryId);
    expect(doc.content.sections[2]!.entries.map((e) => e.id)).toEqual([a.entryId]);
  });

  it("drops empty field values and clears the end month for a current role", () => {
    let { doc, entryId } = d.addEntry(base(), "s-exp");
    doc = d.setField(doc, "s-exp", entryId, "end", "2024-03");
    doc = d.setField(doc, "s-exp", entryId, "client", "Fabrikam");
    doc = d.setField(doc, "s-exp", entryId, "client", "");
    doc = d.setField(doc, "s-exp", entryId, "current", "true");
    expect(doc.content.sections[2]!.entries[0]!.fields).toEqual({ current: "true" });
  });

  it("manages bullets: insert after, edit, move, remove", () => {
    let { doc, entryId } = d.addEntry(base(), "s-exp");
    const b1 = d.addBullet(doc, "s-exp", entryId, "one");
    const b3 = d.addBullet(b1.doc, "s-exp", entryId, "three");
    const b2 = d.addBullet(b3.doc, "s-exp", entryId, "two", b1.bulletId);
    doc = b2.doc;
    const texts = () => doc.content.sections[2]!.entries[0]!.bullets.map((b) => b.text);
    expect(texts()).toEqual(["one", "two", "three"]);

    doc = d.setBullet(doc, "s-exp", entryId, b2.bulletId, "TWO");
    doc = d.moveBullet(doc, "s-exp", entryId, b3.bulletId, 0);
    expect(texts()).toEqual(["three", "one", "TWO"]);
    doc = d.removeBullet(doc, "s-exp", entryId, b1.bulletId);
    expect(texts()).toEqual(["three", "TWO"]);
  });

  it("creates the summary entry on first input and removes nothing when cleared", () => {
    let doc = d.setSingleEntryField(base(), "s-sum", "text", "");
    expect(doc.content.sections[0]!.entries).toHaveLength(0);
    doc = d.setSingleEntryField(doc, "s-sum", "text", "Hello");
    doc = d.setSingleEntryField(doc, "s-sum", "text", "Hello world");
    expect(doc.content.sections[0]!.entries).toHaveLength(1);
    expect(doc.content.sections[0]!.entries[0]!.fields.text).toBe("Hello world");
  });

  it("reorders sections through design.sectionOrder only", () => {
    const doc = d.moveSection(base(), "s-exp", 0);
    expect(doc.design.sectionOrder).toEqual(["s-exp", "s-sum", "s-skl"]);
    expect(doc.content.sections.map((s) => s.id)).toEqual(["s-sum", "s-skl", "s-exp"]); // storage order untouched
    expect(d.orderedSections(doc).map((s) => s.id)).toEqual(["s-exp", "s-sum", "s-skl"]);
    expect(d.moveSection(doc, "s-exp", 99).design.sectionOrder).toEqual(["s-sum", "s-skl", "s-exp"]); // clamped
  });

  it("tolerates a stale section order (unknown, duplicate and missing ids)", () => {
    const doc = d.setDesign(base(), { sectionOrder: ["gone", "s-exp", "s-exp"] });
    expect(d.sectionOrder(doc)).toEqual(["s-exp", "s-sum", "s-skl"]);
  });

  it("adds custom sections freely but standard sections only once", () => {
    let doc = base();
    expect(d.addableSectionTypes(doc)).toEqual(["education", "projects", "certifications", "custom"]);
    const added = d.addSection(doc, "custom");
    doc = d.addSection(added.doc, "projects").doc;
    expect(d.addableSectionTypes(doc)).toEqual(["education", "certifications", "custom"]);
    expect(doc.design.sectionOrder.at(-2)).toBe(added.sectionId);

    doc = d.removeSection(doc, added.sectionId);
    expect(doc.design.sectionOrder).not.toContain(added.sectionId);
    expect(doc.content.sections.some((s) => s.id === added.sectionId)).toBe(false);
  });

  it("hiding a section keeps its content", () => {
    let { doc, entryId } = d.addEntry(base(), "s-exp");
    doc = d.setField(doc, "s-exp", entryId, "title", "Engineer");
    doc = d.setSectionVisible(doc, "s-exp", false);
    expect(doc.content.sections[2]!.visible).toBe(false);
    expect(doc.content.sections[2]!.entries[0]!.fields.title).toBe("Engineer");
  });

  it("detects populated entries (the 'current' flag alone does not count)", () => {
    expect(d.isEntryPopulated({ id: "e", fields: { current: "true" }, bullets: [{ id: "b", text: "  " }] })).toBe(false);
    expect(d.isEntryPopulated({ id: "e", fields: {}, bullets: [{ id: "b", text: "x" }] })).toBe(true);
    expect(d.isEntryPopulated({ id: "e", fields: { title: "Dev" }, bullets: [] })).toBe(true);
  });

  it("move() clamps and ignores bad indexes", () => {
    expect(d.move([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(d.move([1, 2, 3], 2, -5)).toEqual([3, 1, 2]);
    expect(d.move([1, 2, 3], 7, 0)).toEqual([1, 2, 3]);
  });
});

describe("history", () => {
  it("undoes and redoes", () => {
    let h = createHistory("a");
    h = record(h, "b", null, 0);
    h = record(h, "c", null, 10);
    expect(canUndo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe("b");
    h = undo(h);
    expect(h.present).toBe("a");
    expect(canUndo(h)).toBe(false);
    expect(undo(h)).toBe(h);
    h = redo(redo(h));
    expect(h.present).toBe("c");
    expect(canRedo(h)).toBe(false);
  });

  it("coalesces rapid edits to the same field into one undo step", () => {
    let h = createHistory("");
    h = record(h, "H", "contact.fullName", 1000);
    h = record(h, "He", "contact.fullName", 1100);
    h = record(h, "Hey", "contact.fullName", 1200);
    expect(undo(h).present).toBe("");
  });

  it("starts a new step after a pause, for a different field, or after undo", () => {
    let h = createHistory("");
    h = record(h, "a", "f1", 0);
    h = record(h, "ab", "f1", COALESCE_MS + 1);
    expect(undo(h).present).toBe("a");

    h = record(h, "ab!", "f2", COALESCE_MS + 2);
    expect(undo(h).present).toBe("ab");

    h = undo(h);
    h = record(h, "abX", "f2", COALESCE_MS + 3);
    expect(undo(h).present).toBe("ab");
  });

  it("a new edit clears redo, and the stack is capped", () => {
    let h = createHistory(0);
    h = record(h, 1, null, 0);
    h = undo(h);
    h = record(h, 2, null, 0);
    expect(canRedo(h)).toBe(false);

    for (let i = 3; i < HISTORY_LIMIT + 50; i++) h = record(h, i, null, 0);
    expect(h.past.length).toBe(HISTORY_LIMIT);
  });
});

describe("month input", () => {
  it.each([
    ["03/2024", "2024-03"],
    ["3/2024", "2024-03"],
    ["12-2019", "2019-12"],
    ["2024-03", "2024-03"],
    ["Mar 2024", "2024-03"],
    ["september 2021", "2021-09"],
    ["  ", ""],
  ])("parses %s", (input, expected) => expect(parseMonthInput(input)).toBe(expected));

  it.each(["13/2024", "0/2024", "03/24", "2024", "Foo 2024", "03/1800", "3/20245"])("rejects %s", (input) =>
    expect(parseMonthInput(input)).toBeNull(),
  );

  it("formats stored months for editing", () => {
    expect(formatMonthInput("2024-03")).toBe("03/2024");
    expect(formatMonthInput("")).toBe("");
    expect(formatMonthInput(undefined)).toBe("");
  });
});

describe("drafts", () => {
  const memory = (): Storage => {
    const map = new Map<string, string>();
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
      clear: () => map.clear(),
      key: (i) => [...map.keys()][i] ?? null,
      get length() {
        return map.size;
      },
    };
  };

  it("signing out leaves no one's unsaved edits behind, and touches nothing else", () => {
    const storage = memory();
    writeDraft(storage, "r1", { doc: base(), baseRevisionId: "rev1", savedAt: "2026-11-30T00:00:00Z" });
    writeDraft(storage, "r2", { doc: base(), baseRevisionId: "rev2", savedAt: "2026-11-30T00:00:00Z" });
    storage.setItem("careerstudio:theme", "dark");
    clearAllDrafts(storage);
    expect(readDraft(storage, "r1")).toBeNull();
    expect(readDraft(storage, "r2")).toBeNull();
    expect(storage.getItem("careerstudio:theme")).toBe("dark");
    expect(() => clearAllDrafts(undefined)).not.toThrow();
  });

  it("round-trips and clears", () => {
    const storage = memory();
    writeDraft(storage, "r1", { doc: base(), baseRevisionId: "rev1", savedAt: "2026-11-30T00:00:00Z" });
    expect(readDraft(storage, "r1")?.baseRevisionId).toBe("rev1");
    expect(readDraft(storage, "other")).toBeNull();
    clearDraft(storage, "r1");
    expect(readDraft(storage, "r1")).toBeNull();
  });

  it("ignores corrupt data and survives a failing or missing storage", () => {
    const storage = memory();
    storage.setItem("careerstudio:draft:r1", "{not json");
    expect(readDraft(storage, "r1")).toBeNull();
    storage.setItem("careerstudio:draft:r1", JSON.stringify({ doc: {}, baseRevisionId: 1 }));
    expect(readDraft(storage, "r1")).toBeNull();

    const failing = { ...memory(), setItem: () => { throw new Error("QuotaExceededError"); } } as Storage;
    expect(() => writeDraft(failing, "r1", { doc: base(), baseRevisionId: "x", savedAt: "" })).not.toThrow();
    expect(() => writeDraft(undefined, "r1", { doc: base(), baseRevisionId: "x", savedAt: "" })).not.toThrow();
    expect(readDraft(undefined, "r1")).toBeNull();
  });
});

describe("cleaning a snapshot for saving", () => {
  it("trims text, drops blank points and empty entries, and keeps everything else", () => {
    const doc: Doc = {
      name: "  My resume ",
      design: {} as ResumeDesign,
      content: {
        schemaVersion: 1,
        contact: { fullName: " Avery Example ", email: "", phone: "", location: "", linkedin: "", portfolio: "" },
        sections: [
          {
            id: "s1", type: "experience", title: " Experience ", visible: true,
            entries: [
              { id: "e1", fields: { title: " Lead ", employer: "Northwind", client: "  " }, bullets: [{ id: "b1", text: " Built it. " }, { id: "b2", text: "   " }] },
              { id: "e2", fields: { current: "true" }, bullets: [{ id: "b3", text: "" }] },
            ],
          },
        ],
      },
    };
    const clean = d.cleanForSave(doc);
    expect(clean.name).toBe("My resume");
    expect(clean.content.contact.fullName).toBe("Avery Example");
    expect(clean.content.sections[0]!.title).toBe("Experience");
    expect(clean.content.sections[0]!.entries).toEqual([{ id: "e1", fields: { title: "Lead", employer: "Northwind" }, bullets: [{ id: "b1", text: "Built it." }] }]);
    expect(doc.content.sections[0]!.entries).toHaveLength(2); // the original is untouched
  });
});
