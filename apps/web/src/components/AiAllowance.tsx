"use client";

import { useEffect, useState } from "react";
import { api, type AiBudget } from "@/lib/api";

/** How many AI runs this account has used today. Shown only when a limit is set. */
export function AiAllowance() {
  const [budget, setBudget] = useState<AiBudget | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getAiBudget(controller.signal)
      .then((r) => setBudget(r.data))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!budget || budget.limit === null) return null;
  return (
    <section className="card account-card" aria-labelledby="allowance-heading" style={{ marginTop: 14 }}>
      <h2 id="allowance-heading">AI allowance</h2>
      <p>
        <strong>
          {budget.used} of {budget.limit}
        </strong>{" "}
        AI runs used today.
      </p>
      <p className="hint">
        A run is one piece of AI work: reading a resume, analysing a job, researching a client, tailoring, or writing a reply. When the
        allowance is used up, the built-in rules do the work instead and the page says so. It starts again at midnight UTC.
      </p>
    </section>
  );
}
