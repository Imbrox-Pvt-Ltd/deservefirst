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

const PLATFORM = Symbol('platform');

/**
 * Who is asking. Always stated: a caller that leaves it out does not compile,
 * and one that gets past the compiler is refused.
 *
 * Work somebody started carries that person's right, read again when it runs,
 * because it may have been taken away meanwhile. An app's token carries the
 * permissions the app was given.
 */
export interface PublishRight {
  readonly canPublish: boolean | typeof PLATFORM;
}

/**
 * What the platform does by itself: a scheduler, a migration, a seed. Never for
 * anything a person or an app asked for. A symbol, so no request can spell it.
 */
export const BY_PLATFORM: PublishRight = { canPublish: PLATFORM };

export const mayPublish = (right: PublishRight): boolean =>
  right?.canPublish === true || right?.canPublish === PLATFORM;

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
export function assertMayChangeLive(right: PublishRight, reach: Reach): void {
  if (reach === 'draft' || mayPublish(right)) return;
  throw new LiveContentError(SENTENCES[reach], `content.live.${reach}`);
}
