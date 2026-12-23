/**
 * Web · lib/messages.ts
 * Contact messages as their screens read them.
 * Layer: web/lib (pure).
 */

/** `subscribed` is an address left in a sign-up form: a subscriber, not a message. */
export type MessageStatus = 'new' | 'read' | 'replied' | 'spam' | 'subscribed';

/** What deleting a message, removing a subscriber and the export need. */
export const MANAGE_MESSAGES = 'store.messages.manage';

/** The tab, and the address that opens it. */
export const SUBSCRIBERS = 'subscribers';
export const subscribersPath = (handle: string): string => `/store/${handle}/messages?savedViewId=${SUBSCRIBERS}`;

export interface MessageDto {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly body: string;
  readonly status: MessageStatus;
  /** The storefront page the form was on, when it is known. */
  readonly sourcePath: string | null;
  readonly createdAt: string;
}

/** On the store's clock, naming the zone where one message stands alone. */
export function messageTime(
  at: string,
  clock: { readonly locale: string; readonly timeZone: string },
  withZone = false,
): string {
  return new Intl.DateTimeFormat(clock.locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: clock.timeZone,
    ...(withZone ? { timeZoneName: 'short' as const } : {}),
  }).format(new Date(at));
}

const LIST_LENGTH = 160;

/** Enough to decide whether it needs an answer; the rest is on its own page. */
export function messageStart(body: string): string {
  const line = body.replace(/\s+/g, ' ').trim();
  const letters = [...line];
  return letters.length > LIST_LENGTH ? `${letters.slice(0, LIST_LENGTH - 1).join('')}…` : line;
}

/**
 * Opens the reader's own mail program, addressed to the visitor.
 *
 * The address is a stranger's, so everything in it is encoded: `a@b.co?bcc=…`
 * must stay part of the address and not become an instruction.
 */
export function replyLink(email: string, subject: string): string {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}`;
}
