"use client";

import { useAllowances } from "./useAllowances";

const PART = { ai: true } as const;

/** Before an action that uses the AI: how many AI runs are left today. Nothing is shown when there is no limit or it cannot be read. */
export function AiRunsLeft() {
  const { ai } = useAllowances(PART);
  if (!ai || ai.limit === null || ai.remaining === null) return null;
  return (
    <p className="hint" data-testid="ai-runs-left">
      {ai.remaining} of {ai.limit} AI runs left today. If they run out, built-in rules do the work and the page says so.
    </p>
  );
}
