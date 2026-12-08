# ADR 0019: Using fewer AI tokens

Date: 2026-12-01. Status: accepted.

The owner asked for the application's OpenAI usage to be limited. Token use is not recorded yet, so these
are the changes that follow from how the calls are made, not from measurements.

## Decisions

- **Wording is asked for once per resume and job.** Proposing changes again uses the agent's earlier
  wording for the same position and the same revision of the resume, and makes no AI call. What differs
  between two proposals is usually worked out by the application (skills to add, points to take out for
  the page count) and is always worked out anew; the earlier wording goes through the same checks again.
  The person can ask the agent again with "Propose again" (`?fresh=true`).
- **A file is read once.** A resume uploaded for a job whose bytes equal a file already kept with one of
  the same person's resumes is not sent to the reader again: that resume's content is copied. Nothing new
  is stored to make this work, and only the caller's own files are compared.
- **Less is sent.** The profile given to the agents leaves out each skill's kind, and its years and
  top-strength mark where empty. Past decisions go from 20 to 6 and are cut to 220 characters each. A job
  description is cut at 8,000 characters.
- **Model.** `OpenAI:Model` is now `gpt-5.4`, the owner's choice. One setting still covers every AI step.

## Checked

One end-to-end run with fictional data on a throwaway database: client research, analysis, tailoring and
both downloads worked with `gpt-5.4`, and proposing again returned in 0.14 s with no AI call.

## Not done

- Recording tokens per call, and a cap in the application. A budget on the OpenAI project remains the only
  hard limit.
- A separate, cheaper model for the mechanical steps.
- Reusing a read on the profile's own upload (it has a review step and keeps nothing until saved).

## Addition: following an outside review of token use (2026-12-01)

The owner supplied a prioritised list of findings. What was done about each:

1. **Tool round trips removed.** Analysis and tailoring now send one request each. The data the tools used to
   return (profile, resume, requirements, client brief, past decisions) is already in memory, so it is put
   into the request as named sections (`AgentRunner.RunOnceAsync`); the checks on the answer are unchanged.
   The resume's 36-character ids go out as short references ("E3", "B17") and are mapped back. Not done: sending
   job excerpts instead of the whole description to tailoring, which risks losing wording worth mirroring.
2. **Work not yet needed.** Client research is off unless ticked on the form that adds a job, and is limited
   to two searches (`max_tool_calls`). Not done: basic (non-AI) analysis as the default first match, because
   the keyword list used for tailoring comes from the AI analysis; analysis is one small request now.
3. **Results reused.** An analysis is stored with a fingerprint of what it depends on (job, profile skills,
   resume in use, client brief, model); asked for again with the same fingerprint, the stored one is returned.
   A client brief is reused for 30 days, also across the person's positions with the same client; "Research
   again" searches afresh. Tailoring wording is no longer reused once the client has been researched after
   it. Keywords and notes cannot change after a job is created, so they need no invalidation. Not done:
   de-duplicating requests in flight (one person uses the application and the buttons disable while running).
4. **Resume reading.** Not changed. Returning line references instead of copied text changes how every resume
   is read and needs a comparison on real layouts before it replaces the current reader. The profile's own
   upload still reads every time (it keeps nothing until saved).
5. **Models by task.** `OpenAI:Models` gives a model per kind of work; resume reading and analysis use
   `gpt-5.4-mini`, research and tailoring `gpt-5.4`.

Checked with fictional data on a throwaway database: analysis (mini) and tailoring each finished in one
request, with the same match score as before the change, and asking again for the analysis, the research
and the tailoring returned in under 0.2 s with no AI call.

## Addition: every point reviewed, and one cheaper model (2026-12-01)

- **Every experience point is reviewed.** The agent was limited to fifteen changes "that make a real
  difference", so most points were never looked at. It is now told to go through each point of each position
  and reword those that can be clearer, tighter or closer to the job's language, leaving good ones out of its
  answer. Reasons are at most twelve words. A point chosen for removal to fit the pages has its rewording
  dropped. The answer limit for tailoring is tripled, and up to 120 agent changes are kept.
- **Model.** `OpenAI:Model` is `gpt-5.6-luna` for every kind of work, chosen by the owner after reading
  OpenAI's price list (2026-12-01): $0.20 input and $1.20 output per million tokens, against $2.50 and $15.00
  for `gpt-5.4` and $0.75 and $4.50 for `gpt-5.4-mini`. Per-task models (`OpenAI:Models`) remain possible.
- **Fast mode** (`OpenAI:ServiceTiers`, the API's `service_tier: "fast"`) is supported but not set: the price
  list shows it at twice the standard rate, for a tailoring run that takes about fifteen seconds anyway.

Checked with fictional data on a throwaway database with `gpt-5.6-luna`: client research returned a brief
with sources, analysis gave the same match score (63) as `gpt-5.4-mini` and `gpt-5.4` had, tailoring reworded
nine of twelve points, and a five-job Word resume was read in 26 seconds.

## Addition: a temporary record of time and tokens (2026-12-01)

To compare models on the same job, every call to the AI provider is recorded: kind of work, model, seconds,
input, cached, output and reasoning tokens, tier, and a cost estimated from list prices (`AiUsageLog`). Only
figures are kept, never prompts or answers. The latest 500 are held in memory and appended to
`artifacts/ai-usage.jsonl` (not committed); `GET /ai-usage` returns them with totals by step and model, and
the Settings page shows them. It is not per user, and the web-search fee per call is not included. It is
meant to be removed, or replaced by something per user, once the model choice has settled.
