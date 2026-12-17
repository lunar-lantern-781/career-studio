/**
 * The legal pages (privacy, terms, about) and the site footer. Published on the live site from 2026-12-17 (owner decision):
 * the live image is built with NEXT_PUBLIC_LEGAL_PAGES=on (apps/web/Dockerfile). Elsewhere the routes are 404 and the footer is absent.
 */
export const legalPagesOn = (): boolean => ["on", "true", "1"].includes((process.env.NEXT_PUBLIC_LEGAL_PAGES ?? "").toLowerCase());

/** Facts the owner confirmed on 2026-12-17. Download links and backups are what the code and the home server do today. */
export const LEGAL_ENTITY = "Scoutzo";
export const LEGAL_PLACE = "Dallas, TX";
export const LINK_EXPIRY_DAYS = "30 days"; // FileSystemArtifactStore.ArtifactRetentionDays
export const DELETION_DAYS = "30 days";
export const BACKUP_DAYS = "14 days"; // docs/hosting-at-home.md: the last 14 days of nightly backups are kept
export const LAST_UPDATED = "December 17, 2026";
export const GOVERNING_LAW = "the laws of the State of Texas";
