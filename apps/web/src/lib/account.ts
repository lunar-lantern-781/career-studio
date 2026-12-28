/** Who is using the app. `mode` is "local" when this copy runs for one person without a sign-in. */
export interface Session {
  mode: "accounts" | "local";
  signedIn: boolean;
  email: string | null;
  registrationOpen: boolean;
  /** The account still has to open the link emailed to it; AI features wait for that. */
  confirmEmail?: boolean;
  /** The owner's account, which may see app-wide figures such as what the AI has cost. */
  owner?: boolean;
  /** An account is started with a name and an email address, and finished from an emailed link. */
  signupByEmail?: boolean;
  /** The name of the resume uploaded when the account was started, while it waits to be read into the profile. */
  signupResume?: string | null;
  /** A visitor trying the app without an account: a couple of jobs, a tailored resume for each. */
  guest?: boolean;
  /** The free try has made all the jobs it may. */
  guestUsed?: boolean;
  /** How many jobs a free try may make. */
  guestJobs?: number | null;
  /** This copy lets a visitor try the app without an account. */
  guestsAllowed?: boolean;
  /** How long a free try and its work last. */
  guestKeepHours?: number | null;
}

/** "24 hours", "1 hour": how long a free try lasts, for sentences. */
export const keptFor = (hours: number | null | undefined): string => {
  const h = hours && hours > 0 ? hours : 24;
  return h % 24 === 0 && h > 24 ? `${h / 24} days` : h === 1 ? "1 hour" : `${h} hours`;
};

/** Someone with an account of their own, as opposed to a visitor or a free try. */
export const hasAccount = (session: Session | null | undefined): boolean => session?.signedIn === true && session.guest !== true;

/** Pages anyone may open without signing in. Everything else sends a signed-out visitor to sign in. */
export const isPublicPage = (pathname: string): boolean =>
  // Today is the visitor's start page; Jobs > Search shows a visitor a preview in place of the full search; Prepare sends a visitor to it, and
  // its lessons are open to everyone: reading one needs no account (its progress is then kept in the browser only). Writing lessons is the owner's.
  (/^\/(today|jobs\/search|prepare|signin|signup|privacy|terms|about|forgot-password|reset-password|verify-email|complete-signup)(\/|$)/.test(pathname) && !/^\/prepare\/learn\/studio(\/|$)/.test(pathname)) ||
  // A portfolio someone has published is for anyone with its address.
  /^\/p\/[^/]+\/?$/.test(pathname);

/** Pages that are about an account's own things, which a free try does not have. */
export const needsAccount = (pathname: string): boolean => /^\/(me|prepare\/learn\/studio)(\/|$)/.test(pathname);

/** The secret of an emailed link. It travels after "#", which the browser keeps to itself. */
export function tokenFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return token && /^[A-Za-z0-9_-]{20,200}$/.test(token) ? token : null;
}

/** The same limits the server applies (it has the final say). */
export const ACCOUNT_LIMITS = { email: 254, minPassword: 8, maxPassword: 128, name: 100, location: 200 };

/** A first or last name: anything a person is called, but not markup, a link or an email address. */
export function nameProblem(name: string, what: string): string | null {
  const value = name.trim();
  if (!value) return `Enter your ${what}.`;
  if (value.length > ACCOUNT_LIMITS.name) return `Your ${what} can be at most ${ACCOUNT_LIMITS.name} characters.`;
  return /[<>@/\\\u0000-\u001f]/.test(value) || !/\p{L}/u.test(value) ? `Enter your ${what} using letters.` : null;
}

export function locationProblem(location: string): string | null {
  const value = location.trim();
  if (value.length > ACCOUNT_LIMITS.location) return `The location can be at most ${ACCOUNT_LIMITS.location} characters.`;
  return /[<>\u0000-\u001f]/.test(value) ? "Enter a place, such as Chicago, IL." : null;
}

export function emailProblem(email: string): string | null {
  const value = email.trim();
  if (!value) return "Enter your email address.";
  if (value.length > ACCOUNT_LIMITS.email) return `The email address can be at most ${ACCOUNT_LIMITS.email} characters.`;
  return /^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(value) ? null : "Enter an email address like name@example.com.";
}

/** What a new password must satisfy, each with whether this one does. Shown as a checklist while typing. */
export function passwordChecks(password: string, email = ""): { label: string; met: boolean }[] {
  const address = email.trim().toLowerCase();
  const name = address.split("@")[0] ?? "";
  const lower = password.toLowerCase();
  return [
    { label: `At least ${ACCOUNT_LIMITS.minPassword} characters`, met: password.length >= ACCOUNT_LIMITS.minPassword && password.length <= ACCOUNT_LIMITS.maxPassword },
    { label: "An uppercase letter", met: /\p{Lu}/u.test(password) },
    { label: "A number", met: /\p{Nd}/u.test(password) },
    { label: "A special character, such as ! or #", met: /[^\p{L}\p{N}\s]/u.test(password) },
    { label: "Not your email address or the name in it", met: password.length > 0 && lower !== address && !(name.length >= 4 && lower === name) },
  ];
}

export function confirmProblem(password: string, again: string): string | null {
  if (!again) return "Type the password again.";
  return again === password ? null : "The two passwords do not match.";
}

export function newPasswordProblem(password: string, email = ""): string | null {
  const address = email.trim().toLowerCase();
  const name = address.split("@")[0] ?? "";
  if (password && address && (password.toLowerCase() === address || (name.length >= 4 && password.toLowerCase() === name)))
    return "Do not use your email address as the password.";
  if (password.length < ACCOUNT_LIMITS.minPassword) return `Use at least ${ACCOUNT_LIMITS.minPassword} characters.`;
  if (password.length > ACCOUNT_LIMITS.maxPassword) return `Use at most ${ACCOUNT_LIMITS.maxPassword} characters.`;
  if (!/\p{Lu}/u.test(password)) return "Add an uppercase letter.";
  if (!/\p{Nd}/u.test(password)) return "Add a number.";
  if (!/[^\p{L}\p{N}\s]/u.test(password)) return "Add a special character, such as ! or #.";
  return null;
}

/**
 * Where to go after signing in. Only a path inside this app is accepted: a link that names another site
 * (or a path the browser would read as one, like //example.com) falls back to the start page.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f]/.test(next)) return "/today";
  if (/^\/(signin|signup|forgot-password|reset-password|verify-email|complete-signup)(\/|\?|#|$)/.test(next)) return "/today";
  return next;
}

/**
 * The sign-in page's address, remembering the page the person was on. `ended` marks a session that ended while the app
 * was open: the page says so. It carries no account detail, only that flag.
 */
export function signInUrl(from: string | null, ended = false): string {
  const next = safeNext(from);
  const query = [next === "/today" ? "" : `next=${encodeURIComponent(next)}`, ended ? "ended=1" : ""].filter(Boolean).join("&");
  return query ? `/signin?${query}` : "/signin";
}

/** What the sign-in page says to someone sent back because their session ended. Nothing about any account. */
export const SESSION_ENDED = "Sign in again to carry on where you were. Anything you typed and had not saved may need typing again.";
