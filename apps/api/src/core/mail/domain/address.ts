/**
 * Core · mail/domain/address.ts
 * What may be written into a mail header or an SMTP command.
 *
 * An address is REFUSED when it is not one plain mailbox. A name or a subject
 * is CLEANED instead: a colleague whose name holds a line break should still
 * be able to send an invitation, but the break must not start a new header.
 * Layer: domain.
 */

import { domainToASCII } from 'node:url';

import { MailRuleError } from './mail';

/** Letters of any script, and what RFC 5322 allows unquoted. No quotes, comments, commas or brackets. */
const LOCAL_PART = /^[\p{L}\p{N}\p{M}!#$%&'*+/=?^_`{|}~-]+(\.[\p{L}\p{N}\p{M}!#$%&'*+/=?^_`{|}~-]+)*$/u;
const DOMAIN_CHARACTERS = /^[\p{L}\p{N}\p{M}.-]+$/u;
const DOMAIN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * One mailbox in the form it is sent to, or null.
 *
 * Strict on purpose: quoting and comments are legal, and mail software
 * disagrees about who receives such an address.
 */
export function mailbox(candidate: string): string | null {
  const address = candidate.trim();
  const at = address.lastIndexOf('@');
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  if (at < 1 || address.length > 254 || Buffer.byteLength(local) > 64) return null;
  if (!LOCAL_PART.test(local) || !DOMAIN_CHARACTERS.test(domain)) return null;

  const ascii = domainToASCII(domain.toLowerCase());
  return DOMAIN.test(ascii) ? `${local}@${ascii}` : null;
}

export function assertMailbox(candidate: string): string {
  const address = mailbox(candidate);
  // Not repeated back: this message is logged, and the value may hold anything.
  if (!address) throw new MailRuleError('That is not an email address mail can be sent to.');
  return address;
}

/** Enough to recognise somebody by, and to see which mail provider refuses. */
export function maskedAddress(address: string): string {
  const at = address.lastIndexOf('@');
  const [first = ''] = address;
  return at < 1 ? '***' : `${at > 1 ? first : ''}***${address.slice(at)}`;
}

/** Control characters, line separators, and marks that reverse how text reads. */
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]+/g;

/** Text for one header line. */
export function headerText(value: string, limit = 200): string {
  const line = value.replace(UNSAFE, ' ').replace(/ {2,}/g, ' ').trim();
  const characters = [...line];
  return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : line;
}

/** 200 characters are kept, so nothing further on is worth reading. */
const REPLY_READ = 4_000;

/**
 * A mail server's answer, fit to store and log.
 *
 * Servers quote what they refuse, and what we send holds one-time links. So
 * links, addresses and anything long enough to be a token are taken out.
 */
export function redactReply(reply: string): string {
  // Read to the end of a word, so half a token is never what is left.
  const read = reply.length > REPLY_READ ? reply.slice(0, reply.lastIndexOf(' ', REPLY_READ) + 1) : reply;
  return headerText(
    // slow-pattern: REPLY_READ, cut above.
    read
      .replace(/\S*:\/\/\S*/g, '[link]')
      .replace(/\S*token=\S*/gi, '[link]')
      .replace(/\S+@\S+/g, '[address]')
      .replace(/[A-Za-z0-9_+/=-]{20,}/g, '[removed]'),
  );
}
