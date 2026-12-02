import type { Metadata } from "next";
import { ResumeView } from "@/components/ResumeView";

export const metadata: Metadata = { title: "Resume" };

// The library's "View" links land here (the address keeps "edit" for when the editor exists). Until the editor is built this shows the resume read-only.
export default function ResumePage() {
  return <ResumeView />;
}
