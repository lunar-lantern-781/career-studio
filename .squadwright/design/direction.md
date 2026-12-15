# Career Studio: the current visual direction (extract, 2026-12-14)

Source: `apps/web/src/app/globals.css` (10,377 lines, one file, plain CSS per ADR 0005), `apps/web/src/lib/theme.ts`,
`AppShell.tsx`, home, jobs, network and portfolio components. Tokens as they are: `tokens.json` beside this file.
Not checked in a browser: the Playwright MCP did not connect, and the owner's Chrome was left alone. Everything below
is from the code; anything about how it renders is "not verified with my tools".

## 1. What it looks like today, in plain words

- **A calm neutral workspace on a coloured canvas.** Grey-white surfaces (`#f5f6f8` / `#ffffff`, dark `#111418` /
  `#1a1e25`) sit on `html`, which is painted with three fixed radial washes in the theme's colours (`globals.css:866-874`).
  The wash is user-tunable (Subtle 0.45 / Medium 0.8 / Rich 1.15) and off in Plain.
- **Eight themes x three modes x three wash strengths.** Aurora (default, indigo/teal/pink), Ocean, Sunset, Forest
  tint only accents and wash; Midnight, Sand, Graphite also re-tint surfaces and borders; Plain has no wash.
  The architecture is good: themes supply ingredients (`--w1..3`, `--accent-l*`, `--accent-d*`), the mode blocks turn
  them into component tokens (`:9-150`).
- **A dark "stage" as the signature.** The home hero (`.home-hero`, `:6612`), the Learn banner (`.learn-hero`, `:7950`)
  and the lesson scenes (`.scene-stage`, `:8253`; algorithm stage `:5577`) are a deep navy box with a perspective
  grid floor, glass panes that lean toward the pointer, and soft coloured light. This is the 3D hero the owner keeps.
- **Tactile controls.** Since ADR 0034 (`:6173`): primary buttons with a lit top edge and a coloured drop shadow, a
  1px lift on hover with an anti-flicker strip (`:6406-6423`), a moving arrow on "go" links, focus rings from the accent.
- **Pills everywhere.** 35 rules use `999px` (badge, chip, link-go, back-link, tab-note, prep-count, find-skill, ...).
- **Type is system-default.** 14px body, 600 as the working weight (82 uses), headings tightened by negative tracking.
  `Inter` is named first in `--font` (`:6179`) but never loaded (no `@font-face`, no `next/font`), so most people
  see the OS face.
- **Navigation:** a top bar on screens above 760px (`.sidebar` restyled as a bar, ADR 0034 round five, `:7164`),
  a bottom tab bar on phones. Seven places; Portfolio is hidden below 1200px (`:9015`).

## 2. Where it is strong (keep)

| Strength | Where | Why it works |
|---|---|---|
| Token architecture for themes and modes | `:9-150`, `:6463-6521` | Every theme works in light and dark; component CSS mostly reads `--accent`, `--surface`, `--border`. |
| The stage as a recurring motif | `.home-hero`, `.learn-hero`, `.scene-stage` | One memorable, ownable image: a floor that recedes, glass in space. It ties Home, Learn and lessons together. |
| Motion discipline | 16 `no-preference` blocks, 5 `reduce` blocks | Every animation is opt-in to motion; hover lift has a no-flicker fix. |
| Considered links | `:6208-6266` | Three link kinds (inline, go-pill, leaves-app arrow), arrows as masks so screen readers skip them. |
| Accessible defaults | `:182`, `.sr-only`, `.skip-link`, tab roles | Visible focus everywhere; tabs use real `role="tab"`; axe runs in 207 e2e tests (per context). |
| Copy voice in the CSS comments and UI | throughout | Plain, specific English ("Start with one job", "Look around before you sign up"). |
| Side-by-side instead of stacking | `.net-split`, `.jobs-layout`, `.tp-layout`, `.pf-layout`, `.profile-view` | Matches the owner's rule; each collapses to one column or to one-pane-at-a-time below a breakpoint. |

## 3. Inconsistencies (with selectors and lines)

### 3.1 Rules overridden again (the same thing styled two or three times)
The file grew in layers ("Polish" `:2533`, "A more finished look" ADR 0034 `:6173`, rounds three to seven). Later
layers override earlier ones instead of editing them, so the first value is dead but still read by every developer.

| Thing | Declared | Overridden | Effective |
|---|---|---|---|
| `.btn` radius | 6px `:222` | 8px `:2534`, 10px `:6321` | 10px |
| `.card` radius | `var(--radius)`=8px `:1051` | 12px `:2542`, 14px `:6315` | 14px (no longer uses `--radius`) |
| `--radius` | 8px `:11` | 10px `:6180` | 10px; only 11 rules use it |
| `--font` | system stack `:12` | Inter stack `:6179` | Inter (unloaded) |
| `--shadow` (light) | 2 layers `:88` | 3 layers `:6182` | 3 layers |
| `.btn-primary` | flat accent `:239` | + shadow `:2537`, gradient face `:6331` | gradient face |
| `.btn` transition | 140ms ease `:877+` | 140ms + `transform` `:2561`, 150ms `var(--ease)` + `translate` `:6395` | both `transform` (active, `:2575`) and `translate` (hover, `:6408`) live at once |
| `body` line-height | 1.45 `:167` | 1.5 `:6193` | 1.5 |
| `.shell-nav a[aria-current]` | flat soft + inset bar `:539` | gradient `:6371` | gradient + inset bar |
| `.shell-main` max-width | 1100px `:572` | 1200px `:7241` (>=761px), 1560px with portfolio `:8969` | 1200px on most screens |
| `.notice` radius | base `:325` | 12px `:6383` | 12px |

### 3.2 Radii: 18 distinct values
3, 4, 5, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 22, 28px, 999px and 50%, plus five one-sided variants. The everyday
family alone mixes 6 (23 uses), 8 (26), 10 (36) and 12 (15). Segmented tabs are 8/6px (`:707`, `:715`) while the
buttons beside them are 10px; home tiles 16px, hero 22px, stages 14px.

### 3.3 Type: 20 sizes, 7 weights, no scale
Sizes 10, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17, 18, 19, 20, 22, 24, 25, 26, 30, 34px and 8 different `clamp()`s.
Half-pixel sizes (11.5, 12.5, 13.5) sit beside their neighbours with no role. Weights 400, 500, 600, 650, 700, 750, 800;
650 and 750 only render as intended with a variable font that is not loaded. The page title is 24px (`.page-head h1`
`:691`) while the hero h1 is 26-38px and section h2s vary between 15 and 20px, so the step from title to section is
small and inconsistent. 13px is the most-used size (62), below the 14px body: much of the UI is secondary text.

### 3.4 Colour outside the tokens
- **The stage ignores the theme.** `#0c1130`, `#0b1030 -> #151b48 -> #0a0d26`, `#c7d2fe`, `#dbe3ff`, `#1e1b4b` and
  `rgba(165,180,252,.3)` are hard-coded in the home hero (`:6619-6690`), the Learn banner (`:7956-7966`) and the stages
  (`:5584`, `:8255`). Only the radial lights read `--accent-d`/`--w2`/`--w3`. In Sunset, Forest or Sand the hero is
  still an indigo night with indigo text and an indigo-glow CTA (`:6676-6690`).
- **Tailwind-palette hexes as one-offs:** `#f59e0b` (16 uses), `#7c3aed` (13), `#10b981` (10), `#047857` (10),
  `#d97706` (9), `#2563eb` (8), `#64748b` (10) and more, mostly in Learn and Interview prep (`:4188-6135`). They are
  not theme- or mode-aware, and some pairs overlap with the status tokens (`--success` vs `#10b981`/`#047857`).
- **Home tiles:** tones `#0d9488`, `#c2410c`, `#7c3aed` (`:6864-6866`) fixed in every theme; tile "a" alone follows
  `--accent`.
- 76 `box-shadow` declarations, 16 through a token.

### 3.5 Spacing has no system
No spacing variables. Gaps use 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 28, 34px. The bulk is
6/8/10/12/14 (a 2px step), not a 4 or 8 grid. Panels in the same position differ: `.net-split` gap 14px, `.net-two` 16px,
`.home` 16px then 18px (`:637` vs `:6608`), `.jobs-layout` 14px.

### 3.6 Competing breakpoints
760/761 is the real phone line (22 + 6 uses). Above it, splits open at 1000px (`.net-split`, `.jobs-layout`,
`.tp-layout`, `.profile-view`), at 1200px (`.pf-layout`, `.net-two`, Portfolio nav item via `max-width: 1199px`),
and at 1100/1180/960/900/860/640/480px for one block each. A tablet at 1024-1199px therefore shows some screens
side by side and others stacked, and the nav loses Portfolio there. 999px and 1000px are both written out
(`:10353`, `:10359`) where one `min-width` would do.

### 3.7 Two tab styles, eight copies of the keyboard logic
- **Underline tabs** `.job-tabs [role=tab]` (`:2480-2531`): used for page parts in 8 components (Find jobs entry,
  Interview prep, Job emails, Position detail, Profile, Settings, Network, Portfolio editor as `.job-tabs pf-tabs`).
  The class name says "job" but it is the app-wide tab.
- **Segmented control** `.tabs` (`:704-726`) with `role="group"` + `aria-pressed`: Resume library ("Show") and Find
  jobs ("Show jobs from", wrapped again in `.find-tabs` `:3119`). Then `:6375` gives `.tabs button` the underline-tab
  radius `8px 8px 0 0`, which breaks the pill-inside-pill look of the segmented control.
- Arrow-key handling is re-written in each tablist component under three names (`onTabKey`, `onKey`, `onPartKey`).
  Not a visual bug today, but the reason tab behaviour can drift.

### 3.8 Pills: one shape, many components
`.badge` (`:358`), `.chip` (`:1186`), `.chip-check`, `.rv-tag`, `.tab-note`, `.find-skill`, `.prep-count`,
`.learn-kind`, `.home-chips i`, `.pf-chips li`, `.find-direct`, `.skill-learn-mark`: each sets its own padding, size
(11-13px) and colour. `.badge.must`, `.badge.accepted` add variants in two other places (`:1577`, `:1715`).
`className="tag"` (5 error labels) is only styled inside `.field-msg` (`:320`).

### 3.9 Naming that no longer matches the layout
`.sidebar` is a top bar on wide screens and a bottom bar on phones; `.shell-nav` was a vertical list. The brand
wordmark `.brand` (`:500-510`) still carries the old sidebar styling (uppercase-style tracking 0.14em, gradient text).

### 3.10 Duplicated token blocks by design
The dark tokens are written twice (system-dark media query and `[data-mode=dark]`, `:100-150`), and each rich theme's
surfaces four times (`:6505-6521`), with comments asking to keep them identical. It works, but every new token must be
added in two or four places; one missed copy gives a mode that differs from its system twin.

## 4. What looks generic or AI-made, and how to make it feel designed without flattening it

Keep: the stage, the colour wash, all themes, hover lift and motion. The fixes below make those choices look
deliberate rather than removing them.

| Tell | Where | Make it feel designed |
|---|---|---|
| Gradient text on the wordmark | `.brand` `:507-508` | A solid wordmark in `--text` next to the accent `.logo-mark`. The colour is already in the mark. |
| Gradient-faced primary button | `.btn-primary` `:6331-6346` | Keep the lit top edge and lift; use a flat `--accent` face. The gradient plus coloured glow on every primary reads as template. |
| Indigo glow everywhere on the stage | hero CTA `:6676-6690` (white face + `0 0 0 5px` indigo halo), `rgba(165,180,252,...)` lines | Drive the stage from the theme: one set of `--stage-*` tokens derived from `--accent-d` and `--w*`, so Sunset gets a warm dusk and Forest a green night. Same 3D, now owned by each theme. |
| Purple/indigo as the default brand | Aurora `#6366f1` wash, Midnight, stage | Fine as one theme; as the default it is the most common AI-product colour. Consider a default whose accent comes from the domain (paper, ink, a signal colour from job boards), with Aurora still offered. Decision for the owner. |
| Ambient float loops on the hero | `home-float-a/b/c`, `home-drift`, `home-bar` (`:6918-6990`, 2.6-9s infinite) | Keep the pointer-lean; drop or slow the idle loops to one. Constant motion in a work tool competes with the first action. |
| Pulsing / throbbing | skeleton `pulse` 1.2s (`:795`), `scene-throb` 1.4s (`:8439`) | Skeletons: a slow shimmer or static; throb only on the one element that represents "travelling now". |
| A band of light sweeping a tile on hover | `.home-tile::after` `:6874` | Keep a single hover effect per object: the lift and border tone already say "clickable". |
| Four tiles with an icon circle and a different hue each | `.home-tiles`, `.home-tile.is-b/c/d` | Rank them: the first action (find a job, tailor a resume) larger, the rest smaller; tones from the theme, not fixed hexes. |
| Visitor page as a template landing | `HomeEntry.tsx:154-293`: numbered 3 steps, features, "look around", "you stay in control", comparison table, FAQ, closing CTA | The content is specific and good; the order is the stock SaaS landing. Lead with the live tool (paste a job, see a tailored resume) beside the hero and let the rest move into tabs. |
| Uppercase tracked table heads | `.data-table thead th` `:2549-2553` | Acceptable in data tables only; keep it there and nowhere else. |
| Unloaded Inter, system UI everywhere | `--font` `:6179` | Either ship a face with character (self-hosted, no paid licence) for headings, or drop Inter from the stack and set the type scale deliberately on system-ui. |
| Uniform 600 weight, small type | 82 x 600, 62 x 13px | A real scale (for example 13 / 14 / 16 / 20 / 28) with 400 body, 600 labels, 700 titles creates hierarchy that the boxes and shadows currently carry. |
| Cards in cards, shadow on everything | `.card` with `--shadow` in panels, tiles, home columns | Hierarchy by size and spacing first; reserve shadow for things that float (menus, dialogs, the stage). |

## 5. Layout patterns in use

### 5.1 Shell
| Width | Navigation | Content width |
|---|---|---|
| <= 760px | bottom bar, app name strip at top (`:8668`) | padding 16px 14px 96px |
| 761-1199px | top bar 60px; Portfolio hidden; tighter name 761-960 (`:8693`) | max 1200px |
| >= 1200px | top bar with all seven places | max 1200px, 1560px for Portfolio editor |

### 5.2 Tabs
| Pattern | Class | Used on | Differences |
|---|---|---|---|
| Underline tabs for parts of a page | `.job-tabs` + `role=tablist` | Find jobs entry, Interview prep, Job emails, Position detail, Profile, Settings, Network, Portfolio editor | Portfolio wraps to two rows (`.pf-tabs`); others scroll sideways with no scrollbar; `.tab-note` counts on some. |
| Segmented filter | `.tabs` + `role=group` / `aria-pressed` | Resume library, Find jobs source filter | Inherits an underline-tab corner from `:6375`. |
| One pane at a time on narrow screens | `.pf-panes`, `.tp-panes` (Edit / Preview toggles) | Portfolio editor, tailored preview | A third tab-like control with its own look. |

### 5.3 Side-by-side splits
| Screen | Class | Columns (wide) | Opens at | Narrow behaviour |
|---|---|---|---|---|
| Home (signed in) | `.home-columns` | 1fr / 1.4fr | > 760 | stacked |
| Home hero | `.home-hero` | 1.05fr / 1fr | > 860 | stacked (`:6907`) |
| Profile view | `.profile-view` | 1fr / 1.25fr | 1000 | stacked |
| Tailored preview | `.tp-layout` | 0.9fr / 1.1fr | 1000 | Edit / Preview toggle |
| Network | `.net-split` | minmax(260px, .8fr) / 2fr, `.net-even` 1fr / 1fr | 1000 | stacked |
| Network detail | `.net-two` | 1fr / 1.4fr | 1200 | stacked |
| My jobs + new-job panel | `.jobs-layout[data-open]` | 1fr / minmax(440px, 1.15fr) | 1000 | panel becomes a full-screen sheet with sticky head (`:10359`) |
| Portfolio editor | `.pf-layout` | 1fr / 1fr | 1200 | Edit / Preview toggle |
| Lessons | `.learn-player` grids | 1.75fr / minmax(280px,1fr), 2.2fr / minmax(320px,1fr) | > 1100 | stacked |
| Resume editor | `.edit-layout` | 1.15fr / 1fr | 1500 | stacked |
| Settings | auto-fit minmax(min(100%,340px),1fr) | auto | fluid | stacked |

Where they differ: the list/detail ratio is different on every screen (1:1.25, 0.9:1.1, 0.8:2, 1:1.4, 1:1.15, 1:1);
three breakpoints (1000, 1200, 1500) decide when a split opens; three narrow fallbacks exist (stack, Edit/Preview
toggle, full-screen sheet). The full-screen sheet on My jobs is the most app-like and is the one to standardise on
for "a form beside a list"; the Edit/Preview toggle is right for "a form beside its result".

### 5.4 Panels and surfaces
`.card` (14px, `--shadow`) is the only panel primitive and is nested in many places (cards inside tab panels inside
splits). Notices (12px) and dialogs (`:368`) have their own surface rules. There is no "plain section" primitive, which
is why everything ends up boxed.

## 6. Recommendation for the next step

**Keep and tidy** (the default for this brief). The look is the owner's and the token architecture is sound; the
problems are layering and drift, not direction. In order:
1. Fold the ADR 0034 overrides into the base rules (one definition each for `.btn`, `.card`, `--radius`, `--font`,
   `--shadow`) and add scale tokens for radius (6 / 10 / 14 / pill), type and spacing.
2. Make the stage theme-aware with `--stage-*` tokens; replace the one-off Tailwind hexes with theme or status tokens.
3. One `Tabs` component (underline) and one `Segmented` control; one split primitive with two breakpoints (761, 1000).
A refresh (new default theme, a typeface with character) is a separate decision for the owner.
