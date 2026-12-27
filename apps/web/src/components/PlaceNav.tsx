"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { hasAccount } from "@/lib/account";
import { useSession } from "./Session";

type Item = { href: string; label: string; current: boolean };

/** A strip of links between the parts of a place that are pages of their own. It is a navigation, not a tab strip: each part is an address. */
export function PlaceNav({ label, items }: { label: string; items: Item[] }) {
  return (
    <nav className="place-nav" aria-label={label}>
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.current ? "page" : undefined}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** Jobs: the jobs of the person (Mine, From your email) and the search for more. Shown on the search page; the first two are the tabs of /jobs. */
export function JobsNav() {
  const session = useSession();
  const pathname = usePathname();
  if (!session || session.mode === "accounts" && !hasAccount(session)) return null;
  return (
    <PlaceNav
      label="Jobs"
      items={[
        { href: "/jobs", label: "My jobs", current: false },
        { href: "/jobs#email", label: "From your email", current: false },
        { href: "/jobs/search", label: "Search", current: pathname.startsWith("/jobs/search") },
      ]}
    />
  );
}

/** Prepare: Interviews and Learn. */
export function PrepareNav() {
  const session = useSession();
  const pathname = usePathname();
  if (!session || session.mode === "accounts" && !hasAccount(session)) return null;
  return (
    <PlaceNav
      label="Prepare"
      items={[
        { href: "/prepare", label: "Interviews", current: pathname === "/prepare" },
        { href: "/prepare/learn", label: "Learn", current: pathname.startsWith("/prepare/learn") },
      ]}
    />
  );
}
