import type { Metadata } from "next";
import { ResumeLibrary } from "@/components/ResumeLibrary";

export const metadata: Metadata = { title: "New resume" };

export default function NewResumePage() {
  return <ResumeLibrary createOpen />;
}
