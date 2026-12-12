import type { Metadata } from "next";
import { InterviewPrepHub } from "@/components/InterviewPrepHub";

export const metadata: Metadata = { title: "Interview prep" };

export default function Page() {
  return <InterviewPrepHub />;
}
