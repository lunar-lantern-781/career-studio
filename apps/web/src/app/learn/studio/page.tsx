import type { Metadata } from "next";
import { LessonStudio } from "@/components/learn/LessonStudio";

export const metadata: Metadata = { title: "Lesson studio" };

export default function Page() {
  return <LessonStudio />;
}
