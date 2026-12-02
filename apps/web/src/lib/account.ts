/** Who is using the app. `mode` is "local" when this copy runs for one person without a sign-in. */
export interface Session {
  mode: "accounts" | "local";
  signedIn: boolean;
  email: string | null;
  registrationOpen: boolean;
  /** The account still has to open the link emailed to it; AI features wait for that. */
  confirmEmail?: boolean;
}

/** The secret of an emailed link. It travels after "#", which the browser keeps to itself. */
export function tokenFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return token && /^[A-Za-z0-9_-]{20,200}$/.test(token) ? token : null;
}

/** The same limits the server applies (it has the final say). */
export const ACCOUNT_LIMITS = { email: 254, minPassword: 10, maxPassword: 128 };

export function emailProblem(email: string): string | null {
  const value = email.trim();
  if (!value) return "Enter your email address.";
  if (value.length > ACCOUNT_LIMITS.email) return `The email address can be at most ${ACCOUNT_LIMITS.email} characters.`;
  return /^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(value) ? null : "Enter an email address like name@example.com.";
}

export function newPasswordProblem(password: string): string | null {
  if (password.length < ACCOUNT_LIMITS.minPassword) return `Use at least ${ACCOUNT_LIMITS.minPassword} characters.`;
  if (password.length > ACCOUNT_LIMITS.maxPassword) return `Use at most ${ACCOUNT_LIMITS.maxPassword} characters.`;
  if (new Set(password).size < 4) return "Use a password with more variety.";
  return null;
}

/**
 * Where to go after signing in. Only a path inside this app is accepted: a link that names another site
 * (or a path the browser would read as one, like //example.com) falls back to the start page.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f]/.test(next)) return "/home";
  if (/^\/(signin|signup|forgot-password|reset-password|verify-email)(\/|\?|#|$)/.test(next)) return "/home";
  return next;
}

/** The sign-in page's address, remembering the page the person was on. */
export function signInUrl(from: string | null): string {
  const next = safeNext(from);
  return next === "/home" ? "/signin" : `/signin?next=${encodeURIComponent(next)}`;
}
