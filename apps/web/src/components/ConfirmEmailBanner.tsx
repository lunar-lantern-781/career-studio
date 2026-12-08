"use client";

import { useState } from "react";
import { api, describeError } from "@/lib/api";
import { useSession } from "./Session";

/** Shown on every page until the account's email address is confirmed. */
export function ConfirmEmailBanner() {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");

  if (!session?.confirmEmail) return null;

  const resend = async () => {
    if (busy) return;
    setBusy(true);
    setSaid("");
    try {
      await api.resendVerification();
      setSaid("Sent. Check your inbox and your spam folder.");
    } catch (e) {
      setSaid(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="notice warning confirm-email" aria-label="Confirm your email address">
      <div>
        <strong>Confirm your email address</strong>
        <p>
          We sent a link to <strong>{session.email}</strong>. Open it to turn on the AI features; until then the built-in rules are used.
        </p>
        <p className="save-status" role="status">
          {said}
        </p>
      </div>
      <div className="actions">
        <button type="button" className="btn btn-sm" onClick={resend} disabled={busy} aria-busy={busy}>
          {busy ? "Sending…" : "Send the link again"}
        </button>
      </div>
    </section>
  );
}
