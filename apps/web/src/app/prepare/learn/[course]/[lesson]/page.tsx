import type { Metadata } from "next";
import { LessonPlayer } from "@/components/learn/LessonPlayer";

export const metadata: Metadata = { title: "Lesson" };

export default function Page() {
  return <LessonPlayer />;
}
