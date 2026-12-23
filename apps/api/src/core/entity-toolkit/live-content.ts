/**
 * Core · entity-toolkit/live-content.ts
 * Changing what readers see takes the right to publish.
 *
 * The one rule for everything a store publishes: posts, pages, entries,
 * policies, menus, blogs and the files they show. Somebody without
 * `content.publish` writes drafts. Whatever readers can see, or will see
 * without anybody deciding again, they may read and copy, and not edit, rename,
 * translate, tag, restore or delete.
 *
 * Scheduled counts as live: its date passes by itself, and would take the words
 * saved last with it, not the words somebody approved.
 * Layer: core/entity-toolkit (pure).
 */

export const PUBLISH = 'content.publish';

/** Who is asking. Absent means trusted: a job, a seed, the platform itself. */
export interface PublishRight {
  readonly canPublish?: boolean;
}

export const publishRight = (context: { readonly permissions: readonly string[] }): PublishRight => ({
  canPublish: context.permissions.includes(PUBLISH),
});

/** How a record as it is stored now reaches readers. `always` has no draft at all. */
export type Reach = 'draft' | 'scheduled' | 'live' | 'always';

const SENTENCES: Readonly<Record<Exclude<Reach, 'draft'>, string>> = {
  live: 'This is live on your site, so only somebody who may publish can change or delete it.',
  scheduled: 'This will go live by itself, so only somebody who may publish can change or delete it.',
  always: 'This is on your site as soon as it is saved, so only somebody who may publish can change it.',
};

export class LiveContentError extends Error {
  readonly status = 403;
  readonly code = 'forbidden';
  constructor(
    detail: string,
    /** The catalogue key a screen says it with. */
    readonly reason: string,
  ) {
    super(detail);
    this.name = 'LiveContentError';
  }
}

/** Asked of the record BEFORE the change, and after it when the change can publish. */
export function assertMayChangeLive(actor: PublishRight, reach: Reach): void {
  if (actor.canPublish !== false || reach === 'draft') return;
  throw new LiveContentError(SENTENCES[reach], `content.live.${reach}`);
}
