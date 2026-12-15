import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { SessionGate } from "@/components/Session";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";
import "@/styles/d-shell.css";
import "@/styles/d-screens.css";

// Plus Jakarta Sans, fetched at build time and served by this app (no request to Google from a visitor's browser).
// Latin subset, swap so text shows in the fallback at once; the variable file covers weights 450, 650, 750 and 800.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], display: "swap", variable: "--font-jakarta" });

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
      </body>
    </html>
  );
}
