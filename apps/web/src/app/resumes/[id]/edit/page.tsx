import type { Metadata } from "next";
import { ResumeView } from "@/components/ResumeView";

export const metadata: Metadata = { title: "Resume" };

// The library's "Edit" links land here. Until the editor is built this shows the resume read-only.
export default function ResumePage() {
  return <ResumeView />;
}
