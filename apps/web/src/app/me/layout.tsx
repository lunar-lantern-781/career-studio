import type { ReactNode } from "react";
import { MeFrame } from "@/components/MeFrame";

/** Me: one frame (the shell and the index of things and settings) around every page below it. */
export default function MeLayout({ children }: { children: ReactNode }) {
  return <MeFrame>{children}</MeFrame>;
}
