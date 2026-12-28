import type { Metadata } from "next";
import { VerifyEmail } from "@/components/AccountLinks";

export const metadata: Metadata = { title: "Confirm email address" };

export default function Page() {
  return <VerifyEmail />;
}
