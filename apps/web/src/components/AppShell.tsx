"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SettingsMenu } from "./SettingsMenu";

/** Frame for library-level screens: a top bar with the brand, primary navigation and the settings menu. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const current = (prefix: string) => (pathname.startsWith(prefix) ? ("page" as const) : undefined);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="topnav">
        <div className="brand">CAREER STUDIO</div>
        <nav className="shell-nav" aria-label="Primary">
          <ul>
            <li>
              <Link href="/resumes" aria-current={current("/resumes")}>
                Resumes
              </Link>
            </li>
            <li>
              <Link href="/profile" aria-current={current("/profile")}>
                Profile
              </Link>
            </li>
            <li>
              <Link href="/jobs" aria-current={current("/jobs")}>
                Jobs
              </Link>
            </li>
            <li>
              <Link href="/settings" aria-current={current("/settings")}>
                Settings
              </Link>
            </li>
          </ul>
        </nav>
        <SettingsMenu />
      </header>
      <main id="main" className="shell-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
