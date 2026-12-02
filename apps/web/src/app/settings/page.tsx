import type { Metadata } from "next";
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
      <div className="notice">
        <div>
          <strong>Local single-user mode</strong>
          <p className="muted">
            Career Studio 1.0 runs on this computer for one person, without a sign-in. Do not expose it to a network:
            a real sign-in is required before any hosted deployment.
          </p>
        </div>
      </div>
      <p className="muted" style={{ marginTop: 16 }}>
        Formatting options live in each resume’s Design tab. Your skills live on the Profile page.
      </p>
      <AiUsage />
    </AppShell>
  );
}
