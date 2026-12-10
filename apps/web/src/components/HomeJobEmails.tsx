"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/** On the start page: says so when job requirements were found in the person's email and are waiting. Nothing otherwise. */
export function HomeJobEmails() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api
      .getMail(controller.signal)
      .then((r) => setCount(r.data.newCount))
      .catch(() => {
        // The start page does not depend on this.
      });
    return () => controller.abort();
  }, []);
  if (count === 0) return null;
  return (
    <div className="notice home-mail" role="status">
      <div>
        <strong>{count === 1 ? "1 new job requirement in your email" : `${count} new job requirements in your email`}</strong>
        <p>Found for you and ready to add to My jobs.</p>
      </div>
      <div className="actions">
        <Link className="btn btn-sm btn-primary" href="/job-emails">
          See {count === 1 ? "it" : "them"}
        </Link>
      </div>
    </div>
  );
}
