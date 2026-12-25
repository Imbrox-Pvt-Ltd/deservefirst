/**
 * Contracts · activity.ts
 * What the store activity log can say.
 *
 * Closed lists on purpose. The records behind it hold sentences and old values
 * that somebody typed; the log gives neither, only which of these it was.
 * Layer: contracts (pure).
 */

/** The records whose history the platform keeps, in the order a filter offers them. */
export const ACTIVITY_KINDS = [
  'Store',
  'Page',
  'BlogPost',
  'BlogComment',
  'Policy',
  'MetaobjectDefinition',
  'MetafieldDefinition',
  'Product',
  'Collection',
  'Customer',
  'Company',
  'Location',
  'PurchaseOrder',
  'Transfer',
  'Request',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export const isActivityKind = (value: unknown): value is ActivityKind =>
  (ACTIVITY_KINDS as readonly unknown[]).includes(value);

export const ACTIVITY_ACTIONS = [
  'created', 'updated', 'deleted', 'erased', 'duplicated', 'restored', 'published', 'unpublished',
  'archived', 'exported', 'submitted', 'shipped', 'received', 'cancelled',
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

/** Somebody on the team, the platform or an app, or somebody else. */
export type ActivityActorType = 'staff' | 'system' | 'other';

export interface ActivityEntry {
  readonly id: string;
  readonly at: string;
  /** Null unless it was a member of this organization. */
  readonly actor: string | null;
  readonly actorType: ActivityActorType;
  readonly action: ActivityAction;
  readonly resource: {
    readonly kind: ActivityKind;
    readonly id: string;
    /** What it is called now. Null when it has no name, or is gone for good. */
    readonly title: string | null;
    /** False once it is deleted. */
    readonly exists: boolean;
  };
  /** The names of what changed, never what it was or became. */
  readonly changed: readonly string[];
}

export interface ActivityPage {
  readonly entries: readonly ActivityEntry[];
  /** What this person can narrow the log by. */
  readonly kinds: readonly ActivityKind[];
  /** Where the newer and the older entries begin. Null when there are none. */
  readonly newer: string | null;
  readonly older: string | null;
}
