/**
 * Content · domain/spam-score.ts
 * How much a comment looks like spam, as points a moderator can read.
 *
 * Losing a real comment costs more than showing a moderator a bad one, so the
 * weights are set by what must NOT add up. Links, a familiar phrase, a quick
 * hand and an address with a history are each something an honest visitor does;
 * none reaches the threshold alone. Only a filled hidden field does.
 *
 * No rule looks at the language or script a comment is written in.
 * Layer: domain (pure).
 */

export const SPAM_THRESHOLD = 5;

export type SpamRule =
  | 'honeypot'
  | 'fast'
  | 'links'
  | 'onlyLinks'
  | 'markup'
  | 'nameLink'
  | 'phrases'
  | 'repeated'
  | 'sender';

/** `count` is what was counted. Never a quotation from the comment. */
export interface SpamReason {
  readonly rule: SpamRule;
  readonly points: number;
  readonly count: number;
}

export interface SpamVerdict {
  readonly spam: boolean;
  readonly score: number;
  readonly reasons: readonly SpamReason[];
}

export interface SpamSignals {
  readonly authorName: string;
  readonly body: string;
  /** The field no person can see was filled in. */
  readonly trapped: boolean;
  /** How long the visitor had the form, or null when unknown. */
  readonly elapsedMs: number | null;
  /** Other posts that recently received the same words. */
  readonly otherPostsWithText: number;
  /** Comments from this address that staff recently marked as spam. */
  readonly spamFromSender: number;
}

const LINK = /(?:https?:\/\/|www\.)[^\s<>"'\])]+/gi;
const MARKUP = /\[(?:url|link)=|<a\s[^>]{0,200}href/i;
const FAST_MS = 3000;

/** Offers, not topics: a word like "casino" is also a town, a film and a blog. */
const PHRASES: readonly RegExp[] = [
  /\b(?:viagra|cialis|levitra|tramadol)\b/i,
  /\b(?:online\s+casino|casino\s+bonus|casino\s+en\s+ligne)\b/i,
  /\b(?:payday\s+loans?|loan\s+offer|offre\s+de\s+pr[eê]t)\b/i,
  /\b(?:buy|get|acheter)\s+(?:cheap\s+|real\s+|des\s+)?(?:followers|backlinks|likes|abonn[eé]s)\b/i,
  /\bbuy\s+cheap\b/i,
  /\b(?:bitcoin|crypto|forex)\b[^\n]{0,60}\b(?:guaranteed|double\s+your|recovery\s+expert)\b/i,
  /\b(?:whatsapp|telegram)\b[^\n]{0,20}\+\d[\d\s().-]{7,20}/i,
];

/** Text reduced to what makes two copies the same comment. */
export function comparableText(body: string): string {
  return body.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** "Thanks!" and "Great post" are said by many people. A paragraph is not. */
export function isDistinctive(body: string): boolean {
  return comparableText(body).length >= 40;
}

export function verdictFrom(reasons: readonly SpamReason[]): SpamVerdict {
  const score = reasons.reduce((total, reason) => total + reason.points, 0);
  return { spam: score >= SPAM_THRESHOLD, score, reasons };
}

export function scoreComment(signals: SpamSignals): SpamVerdict {
  const { authorName, body } = signals;
  const reasons: SpamReason[] = [];
  const add = (rule: SpamRule, points: number, count = 1) => {
    if (points > 0) reasons.push({ rule, points, count });
  };

  add('honeypot', signals.trapped ? SPAM_THRESHOLD : 0);
  add('fast', signals.elapsedMs !== null && signals.elapsedMs < FAST_MS ? 2 : 0);

  const links = new Set(body.match(LINK) ?? []).size;
  add('links', links >= 10 ? 4 : links >= 5 ? 3 : links >= 3 ? 2 : links >= 1 ? 1 : 0, links);
  const words = body.replace(LINK, '').match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  add('onlyLinks', links > 0 && words <= 3 ? 3 : 0, links);
  add('markup', MARKUP.test(body) ? 3 : 0);
  add('nameLink', (authorName.match(LINK) ?? []).length > 0 ? 2 : 0);

  const phrases = PHRASES.filter((phrase) => phrase.test(body) || phrase.test(authorName)).length;
  add('phrases', phrases >= 2 ? 4 : phrases === 1 ? 2 : 0, phrases);

  const { otherPostsWithText: posts, spamFromSender: marked } = signals;
  add('repeated', posts >= 3 ? 4 : posts >= 1 ? 2 : 0, posts);
  // Low on purpose: an office, a school or a phone network is one address.
  add('sender', marked >= 3 ? 3 : marked >= 1 ? 2 : 0, marked);

  return verdictFrom(reasons);
}
