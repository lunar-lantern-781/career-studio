"use client";

import { ViewTransition, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/**
 * The card of a sign-in screen. The card of one screen and the card of the next are the same named element for the browser, so it moves between
 * them: the old one slides out, the new one slides in (the other way when `transitionTypes={["auth-back"]}` is on the link), and the size grows
 * or shrinks. Pressing Back in the browser slides forward. The style is in d-auth.css; without view transitions the page simply changes.
 */
export function AuthPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <ViewTransition name="auth-panel" default="none" enter="none" exit="none" update="none" share={{ "auth-back": "auth-back", default: "auth-fwd" }}>
      <div className={`auth-card card ${className}`.trim()}>{children}</div>
    </ViewTransition>
  );
}

/** An input with a small icon in front of it (email, password). The input itself is passed in untouched. */
export function WithIcon({ icon, children }: { icon?: IconName; children: ReactNode }) {
  if (!icon) return <>{children}</>;
  return (
    <div className="input-wrap">
      <Icon name={icon} />
      {children}
    </div>
  );
}

/** The tick beside "we have sent it": drawn once, by the style, when it appears. */
export function SentTick() {
  return (
    <svg className="auth-tick" viewBox="0 0 36 36" aria-hidden="true" focusable="false" data-testid="auth-tick">
      <path d="M11 18.5l4.6 4.6 9.4-10" />
    </svg>
  );
}

/** Moves a form once, gently, to go with an error notice. (The style gives no movement to someone who asked for less.) */
const listening = new WeakSet<HTMLElement>();
export function shakeOnce(el: HTMLElement | null) {
  if (!el) return;
  if (!listening.has(el)) {
    listening.add(el);
    el.addEventListener("animationend", (e) => e.target === el && el.classList.remove("auth-shake"));
  }
  el.classList.remove("auth-shake");
  void el.offsetWidth;
  el.classList.add("auth-shake");
}
