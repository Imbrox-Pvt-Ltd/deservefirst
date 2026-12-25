/**
 * Web · app/confirm-store-email/page.tsx
 * Where the link sent to a store's email address leads.
 *
 * Opening it changes nothing: a mail program that follows links ahead would
 * otherwise agree for somebody who has read nothing. The button does.
 * Layer: web.
 */

import { AuthNoAnswer } from '../../components/auth/AuthNoAnswer';
import { ConfirmStoreEmail } from '../../components/auth/ConfirmStoreEmail';
import { platformName } from '../../lib/brand';
import { storeEmailLink } from '../actions/confirm-store-email';

export default async function ConfirmStoreEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { store, token } = await searchParams;
  const link = typeof store === 'string' && typeof token === 'string' ? { store, token } : null;
  const found = link
    ? await storeEmailLink('look', link)
    : { ok: false as const, error: 'auth.linkIncomplete.sub', retry: false };
  if (!found.ok && found.retry) return <AuthNoAnswer title="auth.storeEmail" refusal={found} />;
  return <ConfirmStoreEmail brandName={platformName} link={link} found={found} />;
}
