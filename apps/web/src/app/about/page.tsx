import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { CLAIM, SUPPORT_EMAIL } from "@/lib/copy";

export const metadata: Metadata = { title: "About", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <LegalPage title="About Career Studio">
      <p>Career Studio writes a resume for each job, using only what your resume already says. {CLAIM}</p>
      <p>
        It also helps you find jobs, prepare replies and interviews, and learn. You send everything yourself. Questions?{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
    </LegalPage>
  );
}
