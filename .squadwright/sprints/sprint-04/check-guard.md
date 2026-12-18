# Sprint 04 check guard (against 5c4f519), reviewed 2026-12-17

| Item | Why | Verdict |
|---|---|---|
| `JobReply.tsx:130` eslint-disable exhaustive-deps | The effect fires only when the page's "Write the reply" signal changes, once the reply has loaded; adding `reply`/`write` would re-run it on every load. Same pattern as the existing `adjustSignal` effect. | Kept |
| `TailoringPanel.tsx:296` eslint-disable exhaustive-deps | Same, for the "Tailor my resume" signal (`proposeSignal`). | Kept |
| `jobs.spec.ts` net -2 assertions | The Status select became the stage track (the options assertion is replaced by aria-current on each step); tabs renamed (Overview/Match/Tailor/Interview prep/Job description to Job/Resume/Note/People/Prep); the posting is visible at once on the Job tab, so a "hidden" check became "visible". Every behaviour still has a check. | Design change |
| `profile.spec.ts` net -1 | The Settings button in the bar is gone (Me > Appearance): width and position checks replaced by "no Settings button". | Design change |
| `theme.spec.ts` net -4 | The theme dropdown (aria-expanded, Escape, click outside) no longer exists; the theme is a page. Mode, accent, persistence, reset and both modes' contrast are still checked. | Design change |
