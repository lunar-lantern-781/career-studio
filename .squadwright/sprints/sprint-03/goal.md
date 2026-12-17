# Sprint 03 goal (owner-approved 2026-12-15): flows

From `.squadwright/sprints/sprint-02/flow-audit.md`, all four chosen by the owner:
1. One job, one page: Resume | Reply | People | Prep blocks; email job lands there with reply and download; Find jobs Tailor in one step.
2. Back arrows return to where you came from (fixed parent only as fallback).
3. Adjust tailored points after the resume is made (inverse per change, keep manual edits, revision per change, no AI).
4. Job emails as a "From your email" tab in My jobs; Connect/Automatic/Promotions in Settings > Email; compact Check button.

Also from the Sprint 02 attention check (`.squadwright/sprints/sprint-02/attention-report.md`), the profile cuts, smallest first:
- Project Type defaults to "Personal".
- The Fill review hides fields where the resume says "Not set".
- Forms get one exit, a sticky Save on the phone, and Delete moved away from Save.
- The Profile header is cut to one line.
- The two resume imports merge into one card.
- To consider: an empty profile fills from the first resume at once, with Undo.
- **Flaky server test** seen once on GitHub (push run of PR #14, passed on the PR run and on main's deploy): `JobAcquisitionTests.Discovery_checks_the_directory_against_each_system_…` (expected 0, got 1). ADR 0050 area, not Sprint 02; investigate in Sprint 03.
