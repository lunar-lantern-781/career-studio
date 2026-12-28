import type { ReactNode } from "react";
import { AuthFrame } from "@/components/AuthFrame";

/** Sign in, Sign up, Forgot password and the pages reached from emailed links share one frame: the horizon stays while the card changes. */
export default function Layout({ children }: { children: ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
