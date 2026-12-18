import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { MailSettings } from "@/components/MailSettings";

export const metadata: Metadata = { title: "Email" };

/** Me > Email: connecting Gmail, the automatic replies and the morning email. It is the one home of the Email settings. */
export default function EmailPage() {
  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Email</h1>
          <p className="muted">Connect Gmail, choose what is prepared from it, and the morning email.</p>
        </div>
      </div>
      <MailSettings />
    </AppShell>
  );
}
