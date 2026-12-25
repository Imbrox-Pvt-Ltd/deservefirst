/**
 * Web · app/platform/partner-leads/page.tsx
 * The leads partners have sent, for the operator who answers them.
 * Layer: web.
 */

import { ErrorState } from '../../../components/ErrorState';
import { PlatformLeads } from '../../../components/platform/PlatformLeads';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal, withSearch } from '../../../lib/api';
import { countriesByName } from '../../../lib/partner-profile';
import { keepOpen } from '../../../lib/keep-open';
import type { PlatformLeadDto } from '../../../lib/partner-records';
import { connectionOf } from '../../../lib/platform-tenancy';
import { listQueryFrom } from '../../../lib/stores';

export default adminScreen('/platform/partner-leads', keepOpen(async function PlatformLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  try {
    const [response, countries] = await Promise.all([
      apiFetch<PlatformLeadDto[]>(withSearch('/platform/partner-leads', listQueryFrom(await searchParams))),
      countriesByName(),
    ]);
    return <PlatformLeads connection={connectionOf(response)} countries={countries} />;
  } catch (error) {
    return (
      <ErrorState
        pageTitle="platform.leads.title"
        title="error.load"
        resource="error.resource.partnerLeads"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
