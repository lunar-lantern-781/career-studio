import type { IconName } from "@/components/icons";

/** One place in Me: shared by the index beside the Me pages and by the account menu in the bar, so the two never differ. */
export type MeItem = { href: string; label: string; hint: string; icon: IconName };

export const ME_THINGS: MeItem[] = [
  { href: "/me/profile", label: "Profile", hint: "Jobs, projects, education, skills", icon: "profile" },
  { href: "/me/resumes", label: "Resumes", hint: "Kept resumes and tailored copies", icon: "paste" },
  { href: "/me/people", label: "People", hint: "Contacts, recruiters, messages", icon: "network" },
  { href: "/me/portfolio", label: "Portfolio", hint: "Your public page", icon: "portfolio" },
];

export const ME_SETTINGS: MeItem[] = [
  { href: "/me/email", label: "Email settings", hint: "Gmail and the morning email", icon: "mail" },
  { href: "/me/appearance", label: "Appearance", hint: "Light or dark, accent color", icon: "contrast" },
  { href: "/me/account", label: "Account", hint: "Password, AI allowance", icon: "cog" },
];

/** A resume's editor or the new-resume form: they keep the full width, without the Me index beside them. */
export const isBareMePage = (pathname: string) => /^\/me\/resumes\/.+/.test(pathname);

/** Which part of the Me index an address belongs to (the address itself or anything below it). */
export const isHere = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
