/**
 * Contracts · email.ts
 * What counts as an email address, in one place.
 *
 * It lives here because the browser and the server both need it and they must
 * agree. They did not: the API required a dot in the domain and the sign-in
 * screen accepted anything with an `@`, so `someone@nowhere` passed the form,
 * made a round trip, and came back rejected. A rule enforced in two places with
 * two definitions is a rule that teaches people the form is broken.
 *
 * Deliberately permissive. The real grammar is longer and stranger than anyone
 * writes down, and a stricter pattern rejects addresses that genuinely work —
 * so this catches typos and obvious nonsense, and delivery is what actually
 * proves an address exists.
 * Layer: contracts.
 */

/**
 * One `@`, something either side, and a dot in the domain.
 *
 * The dot is what separates a typo from an address: `ada@example.com` is a
 * person, `ada@example` is almost always a half-typed one. Internal hostnames
 * without a dot are real in theory and absent from any store's customer list.
 *
 * No longer than mail can be sent to, and that is looked at first: on a long
 * run of dots the rest takes seconds, and anybody may type into these fields.
 */
export const EMAIL_PATTERN = /^(?!.{255})[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(candidate: string): boolean {
  return EMAIL_PATTERN.test(candidate.trim());
}

/**
 * Case-folded whole, including the local part.
 *
 * Technically the local part is case-sensitive per RFC 5321, and no mail
 * provider treats it that way. Honouring it would let one person register
 * twice and see two different accounts.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
