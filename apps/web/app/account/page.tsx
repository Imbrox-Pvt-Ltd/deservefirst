/**
 * Web · app/account/page.tsx
 * The person's own account: their name, and the language of the admin.
 *
 * Read fresh, because both are exactly what this screen changes.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { storePaths } from '@deservefirst/contracts';

import { AccountScreen, type AccountDto } from '../../components/account/AccountScreen';
import { ErrorState } from '../../components/ErrorState';
import { SessionUnreadable } from '../../components/SessionUnreadable';
import { adminScreen } from '../../lib/admin-screen';
import { apiFetch, refusal } from '../../lib/api';
import { signInUrl } from '../../lib/auth-entry';
import { keepOpen } from '../../lib/keep-open';
import { readSession } from '../../lib/stores';

export default adminScreen('/account', keepOpen(async function AccountPage() {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl('/account'));

  let account: AccountDto;
  try {
    account = (await apiFetch<AccountDto>('/auth/me')).data;
  } catch (error) {
    return <ErrorState pageTitle="account.title" title="error.load" resource="account.title" {...refusal(error)} />;
  }
  const { storeId, stores } = read.session;
  const store = stores.find((entry) => entry.id === storeId);
  return (
    <AccountScreen
      account={account}
      back={store ? { name: store.name, url: storePaths.root(store.handle) } : null}
    />
  );
}));
