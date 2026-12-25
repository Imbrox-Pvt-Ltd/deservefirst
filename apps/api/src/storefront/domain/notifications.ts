/**
 * Storefront · domain/notifications.ts
 * The emails a store sends that it may word itself, and what may be in them.
 *
 * Only messages something really sends are here. The platform's own letters, a
 * password reset or an invitation, belong to a person or an organisation and
 * go to people who never chose this store, so no store words those.
 *
 * A template is Liquid, and a small part of it: values, a few filters and
 * conditions. No loops, no assignments and no files, so what one can cost is
 * bounded by its length, and it can reach nothing but the values below.
 * Layer: domain (pure).
 */

import type { MailLanguage } from '../../core/mail';

export const SUBJECT_MAX = 200;
export const BODY_MAX = 20_000;
/** Of a finished message. Mail programs cut a longer one off. */
export const RENDERED_MAX = 100_000;
const MAX_VALUES = 100;
/** People told besides the store's own address. */
export const MAX_RECIPIENTS = 10;

export interface TemplateSource {
  readonly subject: string;
  readonly body: string;
}

export interface NotificationKind {
  /** What a subject may name: never a visitor's words, because a subject is what gets logged. */
  readonly subjectValues: readonly string[];
  readonly values: readonly string[];
  readonly defaults: Readonly<Record<MailLanguage, TemplateSource>>;
}

const MESSAGE_SUBJECT = ['shop.name', 'message.received_at'] as const;
const SUMMARY_VALUES = ['shop.name', 'messages.limit', 'messages.received_at', 'messages.url'] as const;

export const NOTIFICATIONS = {
  contact_message: {
    subjectValues: MESSAGE_SUBJECT,
    values: [
      ...MESSAGE_SUBJECT, 'message.body', 'message.page', 'message.url', 'message.can_reply', 'sender.name', 'sender.email',
    ],
    defaults: {
      en: {
        subject: 'New message for {{ shop.name }}, {{ message.received_at }}',
        body: `<h2>New message for {{ shop.name }}</h2>
<p>From: {% if sender.name %}{{ sender.name }} ({{ sender.email }}){% else %}{{ sender.email }}{% endif %}</p>
{% if message.page %}<p>Sent from the page {{ message.page }}</p>{% endif %}
<p>{% if message.can_reply %}To answer, reply to this email.{% else %}To answer, write to the address above.{% endif %}</p>
<blockquote>{{ message.body | newline_to_br }}</blockquote>
<p><a href="{{ message.url }}">Open the message</a></p>`,
      },
      fr: {
        subject: 'Nouveau message pour {{ shop.name }}, {{ message.received_at }}',
        body: `<h2>Nouveau message pour {{ shop.name }}</h2>
<p>De : {% if sender.name %}{{ sender.name }} ({{ sender.email }}){% else %}{{ sender.email }}{% endif %}</p>
{% if message.page %}<p>Envoyé depuis la page {{ message.page }}</p>{% endif %}
<p>{% if message.can_reply %}Pour répondre au visiteur, répondez à cet e-mail.{% else %}Pour répondre au visiteur, écrivez à l’adresse ci-dessus.{% endif %}</p>
<blockquote>{{ message.body | newline_to_br }}</blockquote>
<p><a href="{{ message.url }}">Ouvrir le message</a></p>`,
      },
    },
  },
  contact_messages_summary: {
    subjectValues: SUMMARY_VALUES.slice(0, 3),
    values: SUMMARY_VALUES,
    defaults: {
      en: {
        subject: 'Many messages for {{ shop.name }}, {{ messages.received_at }}',
        body: `<h2>Many messages for {{ shop.name }}</h2>
<p>We email at most {{ messages.limit }} messages one by one within an hour, and that number is reached. Every message is kept in your admin.</p>
<p>These emails start again when fewer messages arrive.</p>
<p><a href="{{ messages.url }}">Open messages</a></p>`,
      },
      fr: {
        subject: 'Beaucoup de messages pour {{ shop.name }}, {{ messages.received_at }}',
        body: `<h2>Beaucoup de messages pour {{ shop.name }}</h2>
<p>Nous envoyons au plus {{ messages.limit }} messages un par un en une heure, et ce nombre est atteint. Tous les messages sont conservés dans votre administration.</p>
<p>Ces e-mails reprendront quand les messages seront moins nombreux.</p>
<p><a href="{{ messages.url }}">Ouvrir les messages</a></p>`,
      },
    },
  },
} as const satisfies Record<string, NotificationKind>;

export type NotificationName = keyof typeof NOTIFICATIONS;

export const isNotification = (name: string): name is NotificationName => Object.hasOwn(NOTIFICATIONS, name);

/**
 * The one with a switch of its own. The summary stands in for these emails when
 * there are too many, so without them there is nothing for it to sum up.
 */
export const SWITCHED: NotificationName = 'contact_message';

/** By name: `sender.email`. */
export type NotificationValues = Readonly<Record<string, string | boolean | null>>;

// --- what a template may hold ----------------------------------------------------

const TAGS = new Set(['if', 'elsif', 'else', 'endif', 'unless', 'endunless', 'comment', 'endcomment']);
const FILTERS = new Set(['newline_to_br', 'default', 'truncate', 'truncatewords', 'upcase', 'downcase', 'capitalize', 'strip']);

export type TemplateField = 'subject' | 'body';

export class NotificationRefused extends Error {
  constructor(
    readonly reason: string,
    readonly pointer?: TemplateField,
    readonly params: Readonly<Record<string, string | number>> = {},
    readonly status = 422,
    readonly code = 'validation_failed',
  ) {
    super(`Notification refused: ${reason}`);
    this.name = 'NotificationRefused';
  }
}

/** What the parser says a text uses. */
export interface UsedIn {
  readonly filters: readonly { readonly name: string }[];
}

/**
 * `(1..5000000)` is a list of five million, whatever little is written. Two dots
 * inside quotes are text; where the quotes do not add up, all that follows counts,
 * and with a backslash, which can put a quote inside a text, so does every one.
 */
function hasRange(source: string, at: number, close: string): boolean {
  const end = source.indexOf(close, at);
  const inside = end === -1 ? source.slice(at) : source.slice(at, end);
  if (!inside.includes('..') && !/["']/.test(inside)) return false;
  const bare = inside.includes('\\') ? inside : inside.replace(/"[^"]*"|'[^']*'/g, ' ');
  return bare.includes('..') || (/["']/.test(bare) && source.includes('..', at));
}

const quoted = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * Refuses what is not in the small part of Liquid a notification has.
 *
 * Every place a tag could begin is looked at, also one the parser would read as
 * text. That may refuse a harmless oddity, and never lets a loop through. `used`
 * is asked last: reading a text costs more than its length allows for.
 */
export function assertTemplateAllowed(field: TemplateField, source: string, known: readonly string[], used: () => UsedIn): void {
  const max = field === 'subject' ? SUBJECT_MAX : BODY_MAX;
  if (source.trim() === '') throw new NotificationRefused(`notifications.error.${field}.empty`, field);
  if (source.length > max) throw new NotificationRefused('notifications.error.tooLong', field, { max });

  for (let at = source.indexOf('{%'); at !== -1; at = source.indexOf('{%', at + 2)) {
    const end = source.indexOf('%}', at);
    const inside = source.slice(at + 2, end === -1 ? undefined : end);
    const tag = /^-?\s*([^\s-]*)/.exec(inside.slice(0, 100))?.[1] ?? '';
    if (!TAGS.has(tag)) throw new NotificationRefused('notifications.error.tag', field, { tag: quoted(tag) });
    if (hasRange(source, at, '%}')) throw new NotificationRefused('notifications.error.range', field);
    if (inside.includes('|')) throw new NotificationRefused('notifications.error.tagFilter', field, { tag: quoted(tag) });
  }

  let values = 0;
  for (let at = source.indexOf('{{'); at !== -1; at = source.indexOf('{{', at + 2)) {
    values += 1;
    const name = /^-?\s*([a-z_][\w.[\]-]*)/i.exec(source.slice(at + 2, at + 200))?.[1]?.replace(/-$/, '');
    if (name !== undefined && !known.includes(name)) {
      throw new NotificationRefused('notifications.error.value', field, { value: quoted(name) });
    }
    if (values <= MAX_VALUES && hasRange(source, at, '}}')) throw new NotificationRefused('notifications.error.range', field);
  }
  if (values > MAX_VALUES) throw new NotificationRefused('notifications.error.tooManyValues', field, { max: MAX_VALUES });

  const unknown = used().filters.find(({ name }) => !FILTERS.has(name));
  if (unknown) throw new NotificationRefused('notifications.error.filter', field, { filter: quoted(unknown.name) });
}
