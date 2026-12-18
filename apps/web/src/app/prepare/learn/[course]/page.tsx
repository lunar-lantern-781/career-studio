import type { Metadata } from "next";
import { CourseView } from "@/components/learn/CourseView";

export const metadata: Metadata = { title: "Course" };

export default function Page() {
  return <CourseView />;
}
