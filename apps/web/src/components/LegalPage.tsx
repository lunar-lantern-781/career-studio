import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { legalPagesOn } from "@/lib/legal";

/** The frame of a legal page. A page that is not published answers 404, as if it did not exist. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  if (!legalPagesOn()) notFound();
  return (
    <main id="main" className="legal-page" tabIndex={-1}>
      <Link href="/today" className="legal-brand">CAREER STUDIO</Link>
      <h1>{title}</h1>
      <p className="legal-draft" role="note">
        This is a draft for review. It describes how Career Studio works today.
      </p>
      {children}
    </main>
  );
}
