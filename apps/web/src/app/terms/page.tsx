import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { Placeholder } from "@/components/Placeholder";
import { SUPPORT_EMAIL } from "@/lib/copy";
import { GOVERNING_LAW, LEGAL_ENTITY, LAST_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <LegalPage title="Terms">
      <p>
        Career Studio helps you tailor your own resume to a job description. You are responsible for the truth of everything in your resume, including any
        suggested point you confirm. We show every change before you download; review the result before sending it to an employer. Career Studio never
        sends anything to an employer for you.
      </p>
      <p>
        Career Studio is currently free during early access, within a daily fair-use limit on AI features. If paid plans are introduced, we will say so
        clearly before anything is charged, and what you have created stays yours to download. AI can be wrong, so check what it writes before you rely on it.
      </p>
      <p>
        The service is provided &ldquo;as is&rdquo;. We do not guarantee interviews or job offers. You can delete your account at any time from Settings.
      </p>
      <p>
        Operated by <Placeholder>{LEGAL_ENTITY}</Placeholder>. Governing law: <Placeholder>{GOVERNING_LAW}</Placeholder>. Questions:{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Last updated <Placeholder>{LAST_UPDATED}</Placeholder>.
      </p>
    </LegalPage>
  );
}
