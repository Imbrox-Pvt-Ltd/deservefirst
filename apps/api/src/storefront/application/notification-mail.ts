/**
 * Storefront · application/notification-mail.ts
 * Turns a notification a store has worded into the email that is sent.
 *
 * Three things stand between a visitor's words and markup. Every value is
 * escaped before the template sees it, so the template cannot forget to. The
 * finished text goes through the platform's sanitiser, so nothing in it runs,
 * whoever wrote it. And the template is given plain values and no objects, so
 * there is nothing in it that could lead to another store's data.
 * Layer: application.
 */

import { replaceTags, sanitiseRichText } from '@deservefirst/contracts';

import { headerText, ownWordsTemplate, type MailLanguage, type MailTemplate } from '../../core/mail';
import {
  assertTemplateAllowed, NotificationRefused, RENDERED_MAX, SUBJECT_MAX,
  type NotificationKind, type NotificationValues, type TemplateField, type TemplateSource,
} from '../domain/notifications';
import { plainText } from '../domain/plain-text';
import { createThemeEngine, defaultContext } from '../engine';

/** Far above what conditions and values take; there are no loops. */
const engine = createThemeEngine(defaultContext(), { timeoutMs: 1_000, memoryLimit: 5_000_000 });

const escaped = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** `sender.email` becomes `{ sender: { email } }`, of the names a kind has and no others. */
function scopeOf(names: readonly string[], values: NotificationValues, write: (text: string) => string): Record<string, unknown> {
  const scope: Record<string, Record<string, unknown>> = {};
  for (const name of names) {
    const [group = '', field = ''] = name.split('.');
    const value = values[name];
    (scope[group] ??= {})[field] = typeof value === 'string' ? (value === '' ? null : write(value)) : (value ?? null);
  }
  return scope;
}

/** Frames and players: no mail program shows them. */
// slow-pattern: the sanitiser closed every tag it left and wrote other angle brackets as entities.
const PLAYERS = /<\/?(?:iframe|video|source)\b[^>]*>/gi;
const NEXT_LINE = /<br>|<\/(?:li|tr)>/g;
const NEXT_PART = /<hr>|<\/(?:p|div|h[1-6]|ul|ol|table|blockquote|pre|figure)>/g;

/** The text part. A link's address is written after its words, or nobody could follow it. */
function textOf(clean: string): string {
  // slow-pattern: the sanitiser closed every link it left, so each match ends.
  const linked = clean.replace(/[\r\n]+/g, ' ').replace(/<a [^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_whole, address: string, inside: string) => {
    const words = plainText(inside);
    return words === '' || words === plainText(address) ? address : `${inside}: ${address}`;
  });
  return replaceTags(replaceTags(linked, NEXT_LINE, '\n'), NEXT_PART, '\n\n')
    .split('\n')
    .map(plainText)
    .filter((line, at, lines) => line !== '' || (at > 0 && lines[at - 1] !== ''))
    .join('\n')
    .trim();
}

/** Only pictures at an https address: no other loads in a mail program, or it loads for all to see. */
function withSafePictures(html: string): { clean: string; dropped: boolean } {
  let dropped = false;
  // slow-pattern: as above, every tag is closed.
  const clean = html.replace(/<img\b[^>]*>/gi, (tag) => {
    if (/ src="https:\/\/[^"]+"/i.test(tag) && !/ srcset=/i.test(tag)) return tag;
    dropped = true;
    return '';
  });
  return { clean, dropped };
}

export interface RenderedNotification {
  readonly mail: MailTemplate;
  /** What the platform took out, by the name of its tag. */
  readonly removed: readonly string[];
}

function checked(field: TemplateField, source: string, known: readonly string[]): void {
  assertTemplateAllowed(field, source, known, () => engine.analyse(field, source));
  const [problem] = engine.problemsIn(field, source, () => false);
  if (problem) throw new NotificationRefused(problem.key, field, problem.params);
}

/** Refuses with a `NotificationRefused` that says which field and why. */
export async function renderNotification(input: {
  readonly kind: NotificationKind;
  readonly source: TemplateSource;
  readonly values: NotificationValues;
  readonly language: MailLanguage;
  readonly brand: string;
}): Promise<RenderedNotification> {
  const { kind, source, values, language, brand } = input;
  checked('subject', source.subject, kind.subjectValues);
  checked('body', source.body, kind.values);

  // A header holds text and not HTML, so its values go in as they are.
  const subject = headerText(await engine.render(source.subject, scopeOf(kind.subjectValues, values, (text) => text)), SUBJECT_MAX);
  if (subject === '') throw new NotificationRefused('notifications.error.subject.empty', 'subject');

  const drawn = await engine.render(source.body, scopeOf(kind.values, values, escaped));
  if (drawn.length > RENDERED_MAX) throw new NotificationRefused('notifications.error.rendersTooLong', 'body');
  const { html, removed } = sanitiseRichText(drawn, 'staffContent');
  const { clean, dropped } = withSafePictures(html.replace(PLAYERS, ''));
  const text = textOf(clean);
  if (text === '') throw new NotificationRefused('notifications.error.body.empty', 'body');
  return { mail: ownWordsTemplate({ language, brand, storeName: String(values['shop.name'] ?? ''), subject, clean, text }), removed: dropped ? [...removed, 'img'] : removed };
}
