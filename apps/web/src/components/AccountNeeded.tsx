"use client";

import Link from "next/link";

/** Shown in place of a page that is about an account's own things, to a visitor on a free try. */
export function AccountNeeded({ heading = "Create an account to use this page", children }: { heading?: string; children?: React.ReactNode }) {
  return (
    <section className="card account-needed" aria-labelledby="account-needed-heading">
      <h1 id="account-needed-heading">{heading}</h1>
      {children ?? (
        <p className="muted">
          With an account, Career Studio keeps your profile and your resumes, tailors as many jobs as you like, and writes replies to
          recruiters. It is free. Sign in if you already have one.
        </p>
      )}
      <div className="reply-actions">
        <Link className="btn btn-primary" href="/signup">
          Create an account
        </Link>
        <Link className="btn" href="/signin">
          Sign in
        </Link>
      </div>
    </section>
  );
}
