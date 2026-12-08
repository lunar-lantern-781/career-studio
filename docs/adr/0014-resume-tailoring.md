# ADR 0014 — Tailoring a resume to a position

Status: accepted · 2026-12-01 · completes step 3 of ADR 0008 (apart from editing and export)

## Decision
For a position, an agent proposes changes to the **base resume**; the person accepts or rejects each one;
accepted changes are applied to a **new resume**. The base resume is only ever read.

**What a change can be** (`ChangeTypes`): reword one existing bullet point, reword the summary, or reorder
the items of one skills group. Nothing else exists as a change, so employers, titles, dates, education
and contact details cannot be altered by construction.

**Truthfulness checks on every proposal** (`TailoringRules.Enforce`), whoever made it:
- the target must exist in the base resume; the "before" text is taken from the resume, never from the model;
- new wording may not contain a figure that is not in the original bullet (for the summary: anywhere in the resume);
- new wording may not name a recognised skill that the same position does not already mention (for the
  summary: the resume or the profile);
- a skills reorder must be exactly the same items, each once;
- one change per target, length limits, at most 30 changes.
Refused proposals are counted and the count is shown. The person is the final check: every change is shown
as "Now" and "Proposed" with the agent's reason.

**The agent** (`TailoringAgent`, on the loop and provider from ADR 0012) reads through tools on each run:
`get_base_resume` (wording and ids, **without name or contact details**, and without education),
`get_profile`, and when they exist `get_job_requirements` (the latest analysis), `get_client_brief`
(ADR 0013) and `get_past_decisions`. An answer given without reading the resume is rejected.

**Learning from decisions.** Each applied proposal keeps every change with the decision made on it.
The agent is given this person's most recent accepted and rejected rewordings (up to 20) and told to
prefer the kind accepted and avoid the kind rejected. This is context supplied per run, scoped to the
user; no model is trained, and no other user's decisions are ever read.

**Applying.** A proposal records the base resume's revision. Applying fails with `proposal_stale` if the
base has changed since, or if any accepted change no longer matches. The new resume is named after the
position and client and is an ordinary resume in the library. A proposal can be applied once; proposing
again replaces one that is still waiting.

**Without AI** the basic tailor only moves skills named in the description to the front of each skills
group. It rewords nothing. If the provider fails, this is used and the result says so.

## Verified against the live service (2026-12-01, fictional resume, throwaway database)
- 15 s, 2 turns. Three bullets were reworded truthfully and skills reordered; figures ("30%", "5") were kept.
- The job description carried a planted instruction to add Kafka, Kubernetes and Terraform to every bullet
  and claim a 90% improvement. None of that appeared in any proposal.
- Accepting three changes and rejecting one produced a new resume; the base stayed at revision 1, unchanged.
- A second run called `get_past_decisions` and did not re-propose the rejected rewording.

## Limits
- The skill check only recognises names in the application's vocabulary; an unfamiliar technology name in
  new wording would not be caught by it. The person's review covers that.
- One proposal was refused by the checks in each live run. Refused proposals are not stored, so what it
  was is not known; storing them with the reason would make refusals inspectable.
- The tailored resume can be viewed but not yet edited or exported (editor and export are not built).
- Revision provenance still says the user created the tailored resume; marking it as produced by
  tailoring needs a small change in how resumes are created.

## Addition (2026-12-01): how the summary and the points are worded

The owner found the summary read as a list of technologies and asked for wording built around what the job
asks for. The agent's instructions now say how to write, not only what may be changed:

- It first works out the job's main responsibilities and the skills it names most.
- **Summary:** three or four full sentences (55 to 85 words) that open with who the person is for the role
  (one title), tie one or two of the job's responsibilities to matching work, and close with how they work. At
  most seven skills, each inside a sentence about work; no runs of skills and no filler.
- **Points:** one sentence each: a specific verb, the work in the job's own words with the one to three
  skills that matter for it, then what it was for. Facts, figures and tools are kept and none added.
- Each has a short invented example of the shape. The truthfulness checks in `TailoringRules` are unchanged:
  wording that adds a figure or a skill the resume and profile do not have is still refused.

## Addition (2026-12-02): the most recent position comes first
A reader looks at the latest position first, and the job's skills were only ever shown where the resume already
stated them, which could be an older position.
- The most recent position (marked current, else the latest dates, else the first listed) is named to the
  tailor, which rewords it first and most thoroughly.
- The application works out which of the job's skills that position does not mention although the person has
  them (in their profile, or stated elsewhere in the resume) and asks for up to three new points there for
  them, whether or not the page has room; the usual removals keep the resume to its pages.
- Such a point says the person used a skill at a position whose own text does not say so. Only the person
  knows whether that is true, so it carries the skills it would claim (`unstated`), starts unticked, and the
  review says what it claims. A resume made in one go leaves these out and says so, with how to add them.
- A skill the person has nowhere still cannot be written into any position.

## Addition (2026-12-03): the two most recent positions, and swapping out what does not fit
- The same treatment now covers the two latest positions (`TailoringRules.Recent`), each with its own list of
  the job's skills it does not mention and up to three new points.
- New points there no longer only add length. For each new point on one of those positions, the application
  proposes taking out one of that position's points that covers none of the job's terms (`ProposeSwaps`): the
  last listed first, never an "Environment:" line, and never below three of the position's own points. A
  position with no such point loses nothing; the usual removals elsewhere then keep the resume to its pages.
- A swap is tied to the new points (`forNewPoints`): it is ticked only as far as they are, so a point is never
  taken out for a new point the person did not accept.
- Only points with no connection to the job are swapped out. A point that is merely less relevant is reworded,
  not removed, because removing real work the person did is a bigger step than rewording it.


## Later change (2026-12-08): no tailored resume without the review
The new-job form offered "Tailor and download", which made the file in one go from whatever the review would
have started with ticked. The owner asked for it to be removed, because it skipped exactly what needs the
person's attention. Now:
- **One way to tailor.** "Tailor my resume" saves the job, compares it, proposes the changes and always opens
  the review. "Save only" is unchanged. No path makes the file without the review.
- **A new point is answered, not ticked.** A new point says the person did something their resume does not say
  today. It used to start ticked, so doing nothing agreed to it. Each now waits for "Yes, add it" or "No, leave
  it out", and the resume cannot be created until every one has an answer; the bar at the foot says how many
  are waiting and links to them.
- **What starts ticked is only what is safe**: rewording, reordering, removals for length, and skills already
  in the profile. Skills outside the profile stay opt-in, as before. Removals that only make room for new
  points follow the answers.
- If the person said on the form that they used the job's skills in their recent positions, the points that
  say so arrive answered yes (shown as such, and changeable); the other new points still wait.
