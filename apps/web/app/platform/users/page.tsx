/**
 * Web · app/platform/users/page.tsx
 * The operator's list of people.
 * Layer: web.
 */

import { ErrorState } from '../../../components/ErrorState';
import { PlatformUsers } from '../../../components/platform/PlatformUsers';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal, withSearch } from '../../../lib/api';
import { keepOpen } from '../../../lib/keep-open';
import { connectionOf, type PlatformUserDto } from '../../../lib/platform-tenancy';
import type { SignupPolicy } from '../../../lib/sign-in-methods';
import { currentSession, listQueryFrom } from '../../../lib/stores';
import { withMerchantDates } from '../../format-merchant-date';

export default adminScreen('/platform/users', keepOpen(async function PlatformUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  try {
    const [response, session, signup] = await Promise.all([
      apiFetch<PlatformUserDto[]>(withSearch('/platform/users', listQueryFrom(await searchParams))),
      currentSession(),
      apiFetch<{ policy: SignupPolicy }>('/platform/signup-policy'),
    ]);
    const connection = connectionOf(response);
    const nodes = withMerchantDates(
      connection.nodes.map((row) => ({ ...row })),
      'createdAt',
      session?.locale ?? 'en',
    );
    return (
      <PlatformUsers
        canManage={session?.permissions.includes('platform.users.manage') ?? false}
        signupPolicy={signup.data.policy}
        connection={{ ...connection, nodes }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="platform.users.title"
        title="error.load"
        resource="platform.users.plural"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
