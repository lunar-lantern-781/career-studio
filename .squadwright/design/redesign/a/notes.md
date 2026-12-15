# Direction A: Proof (the editor's desk)

Pitch: your resume, marked up like a proofreader's page, so you can see that nothing was made up.

**The idea.** Career Studio's real difference is truthful tailoring with every change shown, so the look comes from the proof page:
ivory paper, ink, struck words, underlined insertions and margin notes in one vermilion. The 3D stage goes; the hero shows the product's own output, with a tally ("3 reworded, 1 moved up, 1 waits for you, 0 made up").

**Who it is for and why it fits.** For job seekers who are anxious about AI tools inventing things, often working in the evening on one application at a time.
A calm, bookish page says "careful" and makes the promise you can see instead of a paragraph below the fold (differentiators D1, C2).

**What changes most for the user**
- Visitor home: the tool's result is the hero. The 8 stacked sections become 5 tabs (How it works, What it does, You stay in control, Free or with an account, Questions) plus a slim closing line. New (proposal C1): "What job are you looking for?" field → Find jobs.
- One filled button per screen, in ink. Every other action is an outline or a text link. Cards become hairline rules, and shadow appears only on the proof sheet.
- Phone: bottom bar of 4 + More (Find jobs, My jobs, Prep, Network; More = Learn, Portfolio, Profile, Settings), down from 7. The Tailor panel is a full-screen sheet with a sticky Save only / Tailor my resume footer, so the submit is always visible.

**Where things moved (same in B; shared base).** All controls and text on the five screens are present (see `../shared/screens/`).
- Back links are hidden on phone top pages, where the bottom bar does the job. They stay on the job page.
- The Find jobs intro line and the "Posted" filter and skills hint are hidden on phone to bring the first listing up. They are still in the markup, and showing them behind a "Refine" toggle would be the build choice.
- Theme switching: 8 themes become 3 inks (vermilion, blue pencil, green). The mapping is in tokens.json. Light/dark/system stay as they are. The colour-wash strength setting has nothing to act on and would be retired (owner's decision).

**Main action per screen (measured within the first viewport, 1440×900 and 390×844):** Tailor a resume · Tailor my resume (first listing) · Tailor my resume (sticky) · Apply on Greenhouse (the next step once matched) · Write it.
Core task (visitor to a tailored resume): unchanged at the flow level. Clicks are not reduced by the look alone. C1/C3 are separate stories.

**Risks**
- Serif display and ivory may read as "literary" to some engineers. Mitigation: blue-pencil ink and the White paper option.
- Vermilion is close to the danger red. Delete uses a darker red and is always a text or outline button, never filled.
- The hero depends on a real-looking sample. It must stay true to how the review screen works (counts come from the real result).

**Build size: M.** Mostly CSS: new tokens in the existing theme architecture, folding the ADR 0034 layers, one Tabs and one sheet primitive. Two self-hosted fonts via next/font/local.
Markup changes: visitor home (hero figure, sections into tabs), phone bottom bar (4 + More), sticky sheet footer. No API or flow changes.
