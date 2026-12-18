"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect, useRef } from "react";

/**
 * Shown in place of a page that failed while being drawn: a fault in the application, not something the
 * person did. It says so, offers to try again, and gives a way out. What they saved is on the server and is
 * not affected; the fault itself is written to the browser's console for whoever looks into it.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    console.error(error);
    heading.current?.focus();
  }, [error]);

  return (
    <main className="auth-page" id="main">
      <title>Something went wrong · Career Studio</title>
      <div className="auth-card card" role="alert">
        <div className="brand">CAREER STUDIO</div>
        <h1 ref={heading} tabIndex={-1}>
          This page ran into a problem
        </h1>
        <p>It is a fault on our side, not something you did. What you have saved is safe.</p>
        <p>
          <button type="button" className="btn btn-primary" onClick={() => retry()}>
            Try again
          </button>
        </p>
        <p>
          <Link href="/today">Go to the start page</Link>
        </p>
      </div>
    </main>
  );
}
