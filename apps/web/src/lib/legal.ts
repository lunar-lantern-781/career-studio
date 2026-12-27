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
export const LAST_UPDATED = "December 23, 2026";
export const GOVERNING_LAW = "the laws of the State of Texas";

/**
 * Sending a reply from Career Studio is not switched on yet (the server refuses it everywhere until the owner switches it on). This one sentence
 * is what the privacy page and Me > Email say about it. When sending goes on: delete this constant and every place that uses it (search for
 * SENDING_NOT_ON_YET); the sentences around it already describe sending as it will be.
 */
export const SENDING_NOT_ON_YET = "Sending from Career Studio is not switched on yet. Until it is, you send replies yourself: from the draft left in your Gmail, or by copying the reply.";
