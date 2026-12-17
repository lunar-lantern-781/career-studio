import type { Metadata } from "next";
import { JobEmailsRedirect } from "@/components/JobEmailsRedirect";

export const metadata: Metadata = { title: "Job emails" };

/** Job emails is a tab of My jobs now (and its settings are in Settings, Email). This address stays so that old links, bookmarks and the morning email keep working. */
export default function Page() {
  return <JobEmailsRedirect />;
}
