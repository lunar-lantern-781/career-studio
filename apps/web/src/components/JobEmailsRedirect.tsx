"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "./AppShell";

/** The old Job emails address: to the "From your email" tab of My jobs; Google's return (?gmail=...) goes to Settings > Email, where the connection is made. */
export function JobEmailsRedirect() {
  const router = useRouter();
  useEffect(() => {
    const search = window.location.search;
    router.replace(new URLSearchParams(search).has("gmail") ? `/settings${search}#email` : "/jobs#email");
  }, [router]);
  return (
    <AppShell>
      <p className="muted" role="status">
        Opening your job emails…
      </p>
    </AppShell>
  );
}
