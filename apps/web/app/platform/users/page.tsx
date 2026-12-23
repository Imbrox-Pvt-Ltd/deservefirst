/**
 * Web · app/platform/users/page.tsx
 * The operator's list of people.
 * Layer: web.
 */

import { ErrorState } from '../../../components/ErrorState';
import { PlatformUsers } from '../../../components/platform/PlatformUsers';
import { apiFetch, refusal, withSearch } from '../../../lib/api';
import { connectionOf, type PlatformUserDto } from '../../../lib/platform-tenancy';
import { currentSession, listQueryFrom } from '../../../lib/stores';
import { withMerchantDates } from '../../format-merchant-date';

export default async function PlatformUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  try {
    const [response, session] = await Promise.all([
      apiFetch<PlatformUserDto[]>(withSearch('/platform/users', listQueryFrom(await searchParams))),
      currentSession(),
    ]);
    const connection = connectionOf(response);
    const nodes = connection.nodes.map((row) => ({ ...row }));
    return (
      <PlatformUsers
        canManage={session?.permissions.includes('platform.users.manage') ?? false}
        connection={{ ...connection, nodes: withMerchantDates(nodes, 'createdAt', session?.locale ?? 'en') }}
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
}
