"use client";

import Link from "next/link";
import { AppShell } from "./AppShell";
import { signOutAndLeave, useSession } from "./Session";

const THINGS = [
  { href: "/me/profile", label: "Profile", hint: "Your jobs, projects, education and skills" },
  { href: "/me/resumes", label: "Resumes", hint: "The resumes you keep and the tailored copies" },
  { href: "/me/people", label: "People", hint: "Recruiters you keep, messages and reminders" },
  { href: "/me/portfolio", label: "Portfolio", hint: "Your public page" },
] as const;

const SETTINGS = [
  { href: "/me/email", label: "Email", hint: "Gmail, automatic replies, the morning email" },
  { href: "/me/appearance", label: "Appearance", hint: "Light or dark, and the accent color" },
  { href: "/me/account", label: "Account", hint: "Your details, the AI allowance and more" },
] as const;

/**
 * Me: where the person's own things and settings are. An index of links; each opens its own page, and the arrow on each leads back here.
 * (The four places are Today, Jobs, Prepare and Me.)
 */
export function MeIndex() {
  const session = useSession();
  const signedInWithAccount = session?.mode === "accounts" && session.signedIn && session.guest !== true;
  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Me</h1>
          {signedInWithAccount && session?.email && <p className="muted">Signed in as {session.email}</p>}
        </div>
      </div>
      <div className="me-index">
        <section className="me-group" aria-labelledby="me-things">
          <h2 id="me-things">Your things</h2>
          <ul className="me-list">
            {THINGS.map((t) => (
              <li key={t.href}>
                <Link href={t.href}>
                  <span>{t.label}</span>
                  <span className="me-hint">{t.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="me-group" aria-labelledby="me-settings">
          <h2 id="me-settings">Settings</h2>
          <ul className="me-list">
            {SETTINGS.map((t) => (
              <li key={t.href}>
                <Link href={t.href}>
                  <span>{t.label}</span>
                  <span className="me-hint">{t.hint}</span>
                </Link>
              </li>
            ))}
            {signedInWithAccount && (
              <li>
                <button type="button" onClick={signOutAndLeave} data-testid="me-sign-out">
                  <span>Sign out</span>
                </button>
              </li>
            )}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
