import type { Metadata } from "next";
import { AccountSettings } from "@/components/AccountSettings";
import { AiAllowance } from "@/components/AiAllowance";
import { AiUsage } from "@/components/AiUsage";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <AppShell>
      <div className="page-head">
        <h1>Settings</h1>
      </div>
      <div className="notice" style={{ marginBottom: 14 }}>
        <div>
          <strong>Theme</strong>
          <p className="muted">Change the appearance and colour theme from the Settings button in the side bar (the bottom bar on a phone).</p>
        </div>
      </div>
      <AccountSettings />
      <p className="muted" style={{ marginTop: 16 }}>
        Formatting options live in each resume’s Design tab. Your skills live on the Profile page.
      </p>
      <AiAllowance />
      <AiUsage />
    </AppShell>
  );
}
