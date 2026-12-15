"use client";

import { useAllowances } from "./useAllowances";

const PARTS = { ai: true, searches: true, network: true } as const;

/**
 * Your allowances: what is left of each limit, from the endpoints that already report it. A limit is shown as "X of N"
 * only where the server says N (the AI runs); the others say how many are left. Shown only when there is something to show.
 */
export function AiAllowance() {
  const { ai, searches, network, loaded } = useAllowances(PARTS);
  const aiLimited = ai !== null && ai.limit !== null;
  if (!loaded || (!aiLimited && searches === null && network === null)) return null;
  return (
    <section className="card account-card" aria-labelledby="allowance-heading" data-testid="allowances">
      <h2 id="allowance-heading">Your allowances</h2>
      <ul className="allowance-list">
        {searches !== null && (
          <li data-testid="allowance-searches">
            Job searches: <strong>{searches.limit ? `${searches.limit - searches.left} of ${searches.limit}` : `${searches.left} left`}</strong>
            {searches.limit ? " used" : ""} today
          </li>
        )}
        {aiLimited && (
          <li data-testid="allowance-ai">
            AI runs:{" "}
            <strong>
              {ai.used} of {ai.limit}
            </strong>{" "}
            used today
          </li>
        )}
        {network !== null && (
          <li data-testid="allowance-network">
            Network messages: <strong>{network.limit ? `${network.limit - network.left} of ${network.limit}` : `${network.left} left`}</strong>
            {network.limit ? " used" : ""} this month
          </li>
        )}
      </ul>
      <p className="hint">Limits reset at midnight UTC (the monthly one at midnight UTC on the 1st).</p>
      <p className="hint">
        These keep Career Studio free. An AI run is one piece of AI work: reading a resume, analyzing a job, researching a company, tailoring, or
        writing a reply. When the AI runs are used up, built-in rules do the work instead and the page says so. Network messages are the AI-written
        ones; when they are used up a message is written plainly.
      </p>
    </section>
  );
}
