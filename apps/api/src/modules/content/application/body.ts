/**
 * Content · application/body.ts
 * A translated body, held to the rule its original is held to.
 *
 * A theme prints a translation exactly where it prints the original, so markup
 * that is refused in one must be refused in the other.
 * Layer: application.
 */

import { sanitiseRichText } from '@deservefirst/contracts';

/** The `body` among a panel's values, cleaned; nothing when it was not sent. */
export const cleanTranslatedBody = (
  values: Readonly<Record<string, string>>,
): { readonly body?: string } =>
  values.body === undefined ? {} : { body: sanitiseRichText(values.body, 'staffContent').html };
