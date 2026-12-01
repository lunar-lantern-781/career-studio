import type { Metadata } from "next";
import { ResumeLibrary } from "@/components/ResumeLibrary";

export const metadata: Metadata = { title: "My resumes" };

export default function ResumesPage() {
  return <ResumeLibrary createOpen={false} />;
}
