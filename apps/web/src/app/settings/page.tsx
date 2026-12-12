import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { SettingsTabs } from "@/components/SettingsTabs";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">
            Appearance and colour theme are under the Settings button in the bar. Formatting is in each resume’s Design tab, and your skills are on the Profile page.
          </p>
        </div>
      </div>
      <SettingsTabs />
    </AppShell>
  );
}
