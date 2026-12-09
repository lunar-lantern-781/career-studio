import type { Metadata } from "next";
import { JobEmails } from "@/components/JobEmails";

export const metadata: Metadata = { title: "Job emails" };

export default function Page() {
  return <JobEmails />;
}
