/**
 * Content · application/body.ts
 * A translated body and address, held to the rules their originals are held to.
 *
 * A theme prints a translation exactly where it prints the original, so markup
 * that is refused in one must be refused in the other.
 * Layer: application.
 */

import { handleFrom, sanitiseRichText } from '@deservefirst/contracts';

/** The `body` among a panel's values, cleaned; nothing when it was not sent. */
export const cleanTranslatedBody = (
  values: Readonly<Record<string, string>>,
): { readonly body?: string } =>
  values.body === undefined ? {} : { body: sanitiseRichText(values.body, 'staffContent').html };

/**
 * The `handle` among a panel's values, spelled as an address is. One in plain
 * letters is kept as it was typed, as it always was.
 */
export const cleanTranslatedHandle = (
  values: Readonly<Record<string, string>>,
): { readonly handle?: string } =>
  // eslint-disable-next-line no-control-regex
  values.handle === undefined || /^[\u0000-\u007f]*$/.test(values.handle) ? {} : { handle: handleFrom(values.handle) };
