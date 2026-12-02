# ADR 0020: A position the person adds for one job

Date: 2026-12-01. Status: accepted.

## Decision

The person can add up to three positions to a job: their own facts (title, employer, optional client and
location, start and end month or "now") and optional notes on the work. The owner chose both points: the
person supplies the facts, and the position appears only in the resume tailored for that job.

- The application never proposes a position. Inventing an employer, title or dates would be a fabricated
  work history; that was considered and refused.
- They are stored on the position (`ExtraExperienceJson`), not in any resume. When changes are proposed and
  when they are applied, the resume being tailored is taken with those positions inserted into its
  experience section by date (a current one first, then by end, then start). The stored resume is untouched.
- An added position starts with no bullet points. The agent may suggest up to five for it (`add_bullet`),
  from the person's notes when given. For these the notes count as what the position states: a figure or a
  tool in the notes may appear in a point; anything else is refused as for other new points. The person
  accepts or rejects each.
- In a kept Word file (ADR 0016) the position is written as a copy of a neighbouring position's heading
  lines with the title, employer, client, location and dates replaced, the dates in the file's own style
  ("JAN 2026 - PRESENT"), and a copy of one of its bullet paragraphs for each point. If the neighbour's
  heading or its dates are not found with certainty nothing is written and the copy falls back to the
  standard layout, as for any change that cannot be placed.
- Changing the list discards a waiting proposal, and wording the agent proposed before the change is not
  reused, since it does not cover the new position.

## Limits

- In a kept Word file a field the neighbour's heading does not show (for example a location) is not shown
  for the added position either.
- The notes are sent to OpenAI with the job description when the agent runs.
- The placement in a person's own file was checked on one real file by its paragraphs, not by opening the
  result in Word.

## Addition (same day)

- The same form is on the page that adds a job, so a position entered there is stored with the job before
  the first proposal and is included in it.
- Each added position says how many points it should have: 3 to 6, 4 unless chosen. The agent is asked for
  exactly that many and told not to add points elsewhere unless there is room; the application's page
  budget then takes the least relevant points out of other positions to keep to the chosen pages. A warning
  is shown when fewer than three could be written (for example because no AI is set up, or there were no
  notes to write from).

## Addition: notes that ask for points on particular positions (2026-12-01)

The owner's notes on a job asked for architecture points on two named projects and a little mainframe work on
one; each existing position got one new point instead, spread evenly, because the page budget allowed one per
position and the agent was told to spread them.

- When a job has notes, the agent may add up to three points to a position, is told the notes say where the
  new points are wanted, and is told to add none to positions the notes do not mention. Without notes nothing
  changes.
- The notes are the person's own statement of what they did, so a tool or figure named in them may appear
  in a new point even when the profile and that position do not list it. Figures still have to come from the
  notes or the position.
- The page budget is unchanged: points that have least to do with the job are taken out to make room.

Checked with fictional data: notes asking for architecture points on one project and Kafka work on another
produced three architecture points on the first and two Kafka points on the second, and none elsewhere.
