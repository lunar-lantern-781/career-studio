/**
 * The legal pages (privacy, terms, about) and the site footer are drafted but not published (owner decision, 2026-12-15).
 * They appear only when NEXT_PUBLIC_LEGAL_PAGES is "on" at build time; otherwise the routes are 404 and the footer is absent.
 */
export const legalPagesOn = (): boolean => ["on", "true", "1"].includes((process.env.NEXT_PUBLIC_LEGAL_PAGES ?? "").toLowerCase());

/** Facts only the owner can confirm. They stay visible as placeholders until they are sent. */
export const LEGAL_ENTITY = "[legal entity name]";
export const LEGAL_PLACE = "[city, state]";
export const LINK_EXPIRY_DAYS = "[link expiry days]";
export const DELETION_DAYS = "[deletion days]";
export const BACKUP_DAYS = "[backup retention days]";
export const LAST_UPDATED = "[date]";
export const GOVERNING_LAW = "[governing law]";
