/**
 * Web · lib/mailto.ts
 * The only place that makes a link to an email address.
 *
 * The address is something somebody typed, so everything in it is encoded:
 * `a@b.co?bcc=…` must stay part of the address and not become an instruction,
 * and `a%40b.co` must not turn into another address.
 * Layer: web/lib (pure).
 */

export function mailto(email: string, subject?: string): string {
  const at = email.lastIndexOf('@');
  const address = at === -1
    ? encodeURIComponent(email)
    : `${encodeURIComponent(email.slice(0, at))}@${encodeURIComponent(email.slice(at + 1))}`;
  return `mailto:${address}${subject === undefined ? '' : `?subject=${encodeURIComponent(subject)}`}`;
}
