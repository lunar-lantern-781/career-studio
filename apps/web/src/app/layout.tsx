import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { SessionGate } from "@/components/Session";
import { SiteFooter } from "@/components/SiteFooter";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";
import "@/styles/d-shell.css";
import "@/styles/d-screens.css";
import "@/styles/d-legal.css";
import "@/styles/d-profile.css";
import "@/styles/d-suggest.css";
import "@/styles/d-loading.css";
import "@/styles/d-jobpage.css";
import "@/styles/d-flow.css";
import "@/styles/d-job2.css";
import "@/styles/d-emails.css";
import "@/styles/d-today.css";
import "@/styles/d-last.css";
import "@/styles/d-auth.css";
import "@/styles/d-similar.css";

// Plus Jakarta Sans (SIL OFL 1.1, licence next to the file), kept in the repository and served by this app: the build makes no
// request to any other host, and the file cannot change under us. Latin subset, one variable file for every weight (200 to 800).
const jakarta = localFont({
  src: "../fonts/PlusJakartaSans-latin.woff2",
  weight: "200 800",
  style: "normal",
  display: "swap",
  variable: "--font-jakarta",
  fallback: ["Avenir Next", "system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  title: { default: "Career Studio", template: "%s · Career Studio" },
  description: "A personal, evidence-based resume builder.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the boot script sets data-mode/data-theme on <html> before React hydrates.
    <html lang="en" className={jakarta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <SessionGate>{children}</SessionGate>
        <SiteFooter />
      </body>
    </html>
  );
}
