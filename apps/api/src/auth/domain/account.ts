/**
 * Auth · domain/account.ts
 * What a person may say about themselves: their name, and the admin's language.
 *
 * The name is what readers see on a post, so an address is refused as one.
 * Layer: domain (pure).
 */

import { containsEmail } from '@deservefirst/contracts';

import { AuthRuleError } from './refusal';

/** The languages the admin is written in, as a person's account stores them. */
export const ADMIN_LOCALES = ['en-US', 'fr-FR'] as const;

const NAME_MAX = 100;

export function cleanPersonName(
  field: 'firstName' | 'lastName',
  value: string | null | undefined,
): string | null {
  const name = (value ?? '').replace(/\s+/g, ' ').trim();
  if (name === '') return null;
  if (name.length > NAME_MAX) {
    throw new AuthRuleError(field, `must be ${NAME_MAX} characters or fewer`, 'account.error.nameTooLong', {
      max: NAME_MAX,
    });
  }
  if (containsEmail(name)) {
    throw new AuthRuleError(
      field,
      'is shown to readers, so it cannot be an email address',
      'account.error.nameIsEmail',
    );
  }
  return name;
}

/** The admin language nearest to one a browser asked for, or null when it has none. */
export const nearestAdminLocale = (value: string | null | undefined): string | null =>
  ADMIN_LOCALES.find((locale) => locale.split('-')[0] === value?.split('-')[0]?.toLowerCase()) ??
  null;

export function assertAdminLocale(value: string): string {
  const locale = nearestAdminLocale(value);
  if (locale === null) {
    throw new AuthRuleError('locale', 'is not a language of this admin', 'account.error.locale');
  }
  return locale;
}
