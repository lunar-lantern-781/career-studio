# ADR 0005 — Frontend approach and dependencies

Status: accepted · 2026-11-30

## Decision
Next.js (App Router) + TypeScript + React, with **no additional runtime dependencies**.

| Need | Choice | Why not a library |
|------|--------|-------------------|
| Styling | Plain CSS (global tokens + CSS modules) | Small surface; avoids a Tailwind/toolchain dependency. |
| Editor state, undo/redo | `useReducer` with a snapshot history (typing bursts coalesced) | Document is small; a store library adds nothing. |
| Data fetching | Typed `fetch` wrapper | Autosave needs explicit ETag/conflict control anyway. |
| Dialogs / menus | Native `<dialog>`, buttons, `popover`-free simple menus | Built-in focus management and Esc handling. |
| Reordering | HTML5 drag-and-drop on drag handles + move up/down buttons | Keyboard path is mandatory regardless; DnD is progressive enhancement. |
| API access | Next.js rewrite `/api/*` → API | Same-origin requests; no CORS exposure. |
| Editor preview | HTML/CSS rendering using real `pt`/`in` units, labelled *approximate* | Final preview uses renderer output (ADR 0004). |

Dev/test dependencies: Vitest (pure logic: autosave state machine, history, reorder), Playwright +
`@axe-core/playwright` (browser E2E and automated accessibility checks).

## Autosave model
Single in-flight save; 800 ms idle debounce; Ctrl/Cmd+S flushes. States: `saved`, `dirty`, `saving`,
`offline` (auto-retry with backoff, never shows *Saved*), `conflict` (autosave stops; Reload or
Save as copy). Unsaved state is mirrored to `localStorage` and offered for recovery on reopen.
