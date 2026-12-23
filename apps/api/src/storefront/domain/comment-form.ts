/**
 * Storefront · domain/comment-form.ts
 * Reading a comment form, and making a visitor's words safe to print.
 *
 * The template engine does not escape output and themes print
 * `{{ comment.content }}` bare, so the value has to ARRIVE safe. Relying on
 * each theme to remember `| escape` would make one forgetful theme a stored
 * script on every page a stranger can comment on.
 * Layer: domain (pure).
 */

import { handleInPath } from './handle-in-path';
import { asSent } from './redirects';

/** The post a comment URL is about, with any language prefix already removed. */
export interface CommentTarget {
  readonly blogHandle: string;
  readonly articleHandle: string;
  readonly articlePath: string;
}

export function commentTargetOf(path: string): CommentTarget | null {
  const match = /^\/blogs\/([^/]+)\/([^/]+)\/comments\/?$/.exec(path);
  if (!match) return null;
  const [blogHandle, articleHandle] = [match[1]!, match[2]!].map(handleInPath) as [string, string];
  return { blogHandle, articleHandle, articlePath: asSent(`/blogs/${blogHandle}/${articleHandle}`) };
}

/**
 * The form's fields by their short names.
 *
 * Themes write `comment[author]`; a hand-built form may write `author`. The
 * bracketed name wins because it is the documented one. Everything else is
 * kept, since the honeypot check reads its own field by its full name.
 */
export function commentFieldsOf(form: Readonly<Record<string, string>>): Record<string, string> {
  const read = (name: string): string => form[`comment[${name}]`] ?? form[name] ?? '';
  return { ...form, author: read('author'), email: read('email'), body: read('body') };
}

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&#34;',
  "'": '&#39;',
};

/** Safe in text and in a quoted attribute. */
export function escapeVisitorText(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ENTITIES[character] as string);
}

/** Plain text as paragraphs: a blank line starts one, a single newline breaks. */
export function visitorTextToHtml(value: string): string {
  return value
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '')
    .map((paragraph) => `<p>${escapeVisitorText(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/**
 * When the page holding the form was rendered, in milliseconds.
 *
 * A hint and nothing more. A cached page carries the time it was cached, which
 * can only make a visitor look slower, and a bot may send any number it likes.
 */
export const RENDERED_AT_FIELD = 'form_rendered_at';

/** How long the visitor had the form, or null when that cannot be known. */
export function elapsedSince(renderedAt: string | undefined, now: number): number | null {
  if (!renderedAt || !/^\d{13}$/.test(renderedAt)) return null;
  const elapsed = now - Number(renderedAt);
  return elapsed >= 0 ? elapsed : null;
}
