# ADR 0024 — A daily AI allowance per account

Status: accepted · 2026-12-02

## Context
With accounts (ADR 0023) and open registration, every account's AI work is billed to the owner's one key.
Without a limit, one person, or many throwaway accounts, could run up the bill.

## Decision
- A **run** is one piece of AI work a person asks for: reading a resume, analysing a job, researching a
  client, tailoring, writing a reply. Work answered from what is already kept (an unchanged analysis, earlier
  wording) makes no AI call and is not counted.
- Each account may make `Ai:DailyRunsPerAccount` runs a day (default 50) and all accounts together
  `Ai:DailyRunsTotal` (default 500). Days are UTC. Zero or less means no limit. The total is what bounds the
  bill when accounts are cheap to create.
- Over a limit the work is still done, by the built-in rules, with a sentence saying why: the same path as
  when the AI provider is unavailable. Client research has no built-in substitute and answers 429.
- A run the provider failed is given back.
- Counts live in `AiDailyUse` (account, day, runs): no prompts, answers or personal data. The count is
  written with its own statements so it never saves a manager's half-finished changes; under a race the
  total can be passed by a run or two, which is acceptable.
- `GET /ai-budget` and the Settings page show the account its own count.

## Consequences
The temporary `/ai-usage` token figures remain app-wide and should be removed or restricted to the owner
before hosting. A cap on tokens per call is separate (ADR 0019).
