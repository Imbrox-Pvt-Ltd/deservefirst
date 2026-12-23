/**
 * Storefront · domain/feed.ts
 * A blog as an Atom document, and the rules for not sending it twice.
 *
 * Three decisions a feed reader makes the platform pay for if they are wrong:
 *
 *   **The id is not the address.** A reader decides "have I shown this" by
 *   `<id>` alone. An id built from the handle would republish a post to every
 *   subscriber the day somebody fixed a typo in its URL, so it is built from
 *   the record's own id and the store's platform host, neither of which a
 *   merchant can rename.
 *
 *   **Content is escaped, never CDATA.** A post explaining CDATA contains
 *   `]]>`, which closes the section early and turns the rest of the post into
 *   markup. Escaped text has no sequence that can end it.
 *
 *   **Some characters cannot be written at all.** XML 1.0 forbids most control
 *   characters even as references, and one pasted from a word processor makes
 *   the whole document unreadable. They are dropped.
 * Layer: domain (pure).
 */

import { createHash } from 'node:crypto';

import { publicName } from '@deservefirst/contracts';

import { escapeXml } from './sitemap';

/** How many posts a feed carries. A reader polls; it does not need an archive. */
export const FEED_LIMIT = 50;

export interface FeedEntry {
  /** Permanent. Survives a rename and a move between blogs. */
  readonly id: string;
  /** Absolute canonical URL of the post. */
  readonly url: string;
  readonly title: string;
  readonly author?: string | null;
  readonly summary?: string | null;
  readonly content?: string | null;
  readonly tags?: readonly string[];
  readonly publishedAt: string | Date | null;
  readonly updatedAt?: string | Date | null;
}

export interface FeedInput {
  readonly id: string;
  readonly title: string;
  readonly locale: string;
  /** The feed's own absolute address. */
  readonly selfUrl: string;
  /** The page it is a feed OF. */
  readonly pageUrl: string;
  /** Who to name when a post names nobody: Atom requires an author. */
  readonly shopName: string;
  /** When there are no posts to take a date from. */
  readonly updatedAt?: string | Date | null;
  readonly entries: readonly FeedEntry[];
}

/** Everything XML 1.0 allows. Lone surrogates are excluded by the `u` flag. */
const FORBIDDEN = /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;

function xmlText(value: string | null | undefined): string {
  return escapeXml(String(value ?? '').replace(FORBIDDEN, ''));
}

function timeOf(value: unknown): number | null {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : new Date(String(value)).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * When a post last changed, as a subscriber would see it.
 *
 * The later of the two dates: a scheduled post was last EDITED before it went
 * live, and dating it from the edit would file it behind posts already read.
 */
function changedAt(entry: FeedEntry): number {
  return Math.max(timeOf(entry.updatedAt) ?? 0, timeOf(entry.publishedAt) ?? 0);
}

/** The newest change in the feed. Whole seconds, because HTTP dates are. */
export function feedUpdatedAt(input: Pick<FeedInput, 'entries' | 'updatedAt'>): Date {
  const newest = Math.max(timeOf(input.updatedAt) ?? 0, ...input.entries.map(changedAt));
  return new Date(Math.floor(newest / 1000) * 1000);
}

/** Relative addresses in a post mean nothing inside a feed reader. */
function absoluteUrls(html: string, origin: string): string {
  // Two passes: a video has both, and one pass changes only the first in a tag.
  return [
    // slow-pattern: sanitised HTML, in which every `<` has its `>`.
    /(<[^>]*?\s(?:href|src)\s*=\s*)(["'])\/(?!\/)/gi,
    // slow-pattern: the same.
    /(<video [^>]*?\sposter\s*=\s*)(["'])\/(?!\/)/gi,
  ].reduce(
    (text, pattern) =>
      text.replace(pattern, (_match, before: string, quote: string) => `${before}${quote}${origin}/`),
    html,
  );
}

/**
 * A link inside each video. Many readers take the player out and show what was
 * in it, which is nothing: the post would talk about a video that is not there.
 */
function linkedVideos(html: string): string {
  return html.replace(
    // slow-pattern: sanitised HTML, in which every `<` has its `>`.
    /(<video src="([^"]*)"[^>]*? title="([^"]*)"[^>]*>)<\/video>/g,
    (_match, player: string, src: string, title: string) => `${player}<a href="${src}">${title}</a></video>`,
  );
}

export function renderAtomFeed(input: FeedInput): string {
  const origin = new URL(input.pageUrl).origin;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${xmlText(input.locale)}">`,
    `  <id>${xmlText(input.id)}</id>`,
    `  <title>${xmlText(input.title)}</title>`,
    `  <updated>${feedUpdatedAt(input).toISOString()}</updated>`,
    `  <link rel="self" type="application/atom+xml" href="${xmlText(input.selfUrl)}"/>`,
    `  <link rel="alternate" type="text/html" href="${xmlText(input.pageUrl)}"/>`,
    `  <author><name>${xmlText(input.shopName)}</name></author>`,
  ];

  for (const entry of input.entries) {
    const published = timeOf(entry.publishedAt);
    lines.push(
      '  <entry>',
      `    <id>${xmlText(entry.id)}</id>`,
      `    <title type="text">${xmlText(entry.title)}</title>`,
      `    <link rel="alternate" type="text/html" href="${xmlText(entry.url)}"/>`,
      ...(published === null ? [] : [`    <published>${new Date(published).toISOString()}</published>`]),
      `    <updated>${new Date(changedAt(entry)).toISOString()}</updated>`,
      `    <author><name>${xmlText(publicName(entry.author) ?? input.shopName)}</name></author>`,
      ...(entry.tags ?? []).map((tag) => `    <category term="${xmlText(tag)}"/>`),
      ...(entry.summary?.trim()
        ? [`    <summary type="html">${xmlText(absoluteUrls(entry.summary, origin))}</summary>`]
        : []),
      `    <content type="html">${xmlText(linkedVideos(absoluteUrls(entry.content ?? '', origin)))}</content>`,
      '  </entry>',
    );
  }

  return [...lines, '</feed>', ''].join('\n');
}

/** A strong validator: the bytes, and nothing about when they were made. */
export function entityTagOf(body: string): string {
  return `"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;
}

/**
 * Whether the caller already holds exactly this document.
 *
 * `If-None-Match` decides alone when it is sent; the date is only a fallback.
 * The date is compared for EQUALITY rather than "not newer": unpublishing the
 * latest post moves the feed's date backwards, and "not newer" would tell every
 * reader that the withdrawn post is still current.
 */
export function isNotModified(
  sent: { readonly ifNoneMatch?: string | null; readonly ifModifiedSince?: string | null },
  current: { readonly etag: string; readonly lastModified: Date },
): boolean {
  if (sent.ifNoneMatch) {
    const tags = sent.ifNoneMatch.split(',').map((tag) => tag.trim().replace(/^W\//, ''));
    return tags.includes('*') || tags.includes(current.etag);
  }
  return timeOf(sent.ifModifiedSince) === current.lastModified.getTime();
}
