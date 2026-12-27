"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, describeError } from "@/lib/api";
import { checkedAgo, type MailStatus } from "@/lib/mail";
import { Icon } from "./icons";

type Gmail = "unknown" | "connected" | "off";
type Check = { kind: "idle" } | { kind: "busy" } | { kind: "done"; at: string; found: number } | { kind: "error"; message: string };

/**
 * The three tools under the greeting (Sprint 04b, story 1, layout A): Tailor a resume, Search jobs, Check my email.
 * Outlined, so the page's one filled button stays the one filled button; when nothing needs the person, Search jobs is that button.
 * Check my email runs the same mail check as Jobs > Email, in place. Gmail not connected: the same slot says Connect Gmail.
 */
export function HomeTools({ searchFilled, onChecked }: { searchFilled: boolean; onChecked: () => void }) {
  const [gmail, setGmail] = useState<Gmail>("unknown");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [check, setCheck] = useState<Check>({ kind: "idle" });

  useEffect(() => {
    const controller = new AbortController();
    api
      .getMail(controller.signal)
      .then((r) => {
        const status: MailStatus = r.data;
        setGmail(status.gmail.connected ? "connected" : "off");
        setCheckedAt(status.gmail.checkedAt);
      })
      .catch(() => {
        // Unknown: the tool still tries the check, and says so if that fails.
        if (!controller.signal.aborted) setGmail("connected");
      });
    return () => controller.abort();
  }, []);

  const run = async () => {
    if (check.kind === "busy") return;
    setCheck({ kind: "busy" });
    try {
      const r = (await api.checkMail()).data;
      setCheck({ kind: "done", at: new Date().toISOString(), found: r.found });
      setCheckedAt(new Date().toISOString());
      onChecked();
    } catch (e) {
      setCheck({ kind: "error", message: describeError(e) });
    }
  };

  const note =
    check.kind === "busy" ? "Checking…" : check.kind === "done" ? "Checked just now" : check.kind === "error" ? "Not checked" : checkedAt ? checkedAgo(checkedAt) : gmail === "connected" ? "Not checked yet" : null;

  return (
    <>
      <div className="hm-tools" role="group" aria-label="Start something">
        <Link className="hm-tool" href="/jobs#tailor" data-testid="tool-tailor">
          <Icon name="paste" size={24} />
          <b>Tailor a resume</b>
        </Link>
        <Link className={`hm-tool${searchFilled ? " btn-primary is-filled" : ""}`} href="/jobs/search" data-testid="tool-search">
          <Icon name="find" size={24} />
          <b>Search jobs</b>
        </Link>
        {gmail === "off" ? (
          <Link className="hm-tool" href="/me/email" data-testid="tool-email">
            <Icon name="mail" size={24} />
            <b>Connect Gmail</b>
            <small>for job emails</small>
          </Link>
        ) : (
          <button type="button" className="hm-tool" onClick={() => void run()} aria-busy={check.kind === "busy"} disabled={check.kind === "busy"} data-testid="tool-email">
            <Icon name="mail" size={24} />
            <b>Check my email</b>
            {note && <small>{note}</small>}
          </button>
        )}
      </div>
      <div className="hm-tools-status" role="status">
        {check.kind === "done" && check.found > 0 && <span>{check.found === 1 ? "1 new job email" : `${check.found} new job emails`} found, under New for you.</span>}
        {check.kind === "done" && check.found === 0 && <span>No new job emails.</span>}
        {check.kind === "error" && (
          <span className="hm-tools-error">
            {check.message}{" "}
            <button type="button" className="btn btn-sm" onClick={() => void run()} data-testid="tool-email-retry">
              Retry
            </button>
          </span>
        )}
      </div>
    </>
  );
}
