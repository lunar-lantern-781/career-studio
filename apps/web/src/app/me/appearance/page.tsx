import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { ThemeSettings } from "@/components/ThemeSettings";

export const metadata: Metadata = { title: "Appearance" };

/** Me > Appearance: light or dark, and the color theme (it used to be a button in the bar). */
export default function AppearancePage() {
  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Appearance</h1>
          <p className="muted">Light or dark, and the accent color. It is kept in this browser.</p>
        </div>
      </div>
      <div className="card">
        <ThemeSettings />
      </div>
    </AppShell>
  );
}
