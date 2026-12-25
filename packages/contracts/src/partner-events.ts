/**
 * Contracts · partner-events.ts
 * The kinds of thing that happen to a partner's app and to their organization.
 *
 * Named once, because the record, its filter and the sentence on the screen
 * have to mean the same thing.
 * Layer: contracts (pure).
 */

/** What an app's history keeps. */
export const APP_HISTORY_KINDS = [
  'installed', 'scopes-changed', 'uninstalled', 'version-released', 'suspended', 'reactivated',
] as const;
export type AppHistoryKind = (typeof APP_HISTORY_KINDS)[number];

/** What a partner is told of: each is somebody else's decision about something of theirs. */
export const PARTNER_NOTICE_KINDS = [
  'lead-accepted', 'lead-declined', 'app-suspended', 'app-reactivated', 'scope-approved', 'scope-denied',
  'campaign-accepted', 'campaign-declined', 'store-approved', 'store-ended',
] as const;
export type PartnerNoticeKind = (typeof PARTNER_NOTICE_KINDS)[number];

/** The largest file of an app's icon. One shape of 16 by 16 needs far less. */
export const APP_ICON_MAX_BYTES = 10 * 1024;
