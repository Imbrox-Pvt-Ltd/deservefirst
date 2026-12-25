/**
 * Web · app/partners/[partnerId]/apps/[appId]/history/page.tsx
 * What happened to one app, from the records the platform keeps.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../components/ErrorState';
import { PartnerAppHistory } from '../../../../../../components/partners/PartnerAppHistory';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { ApiError, apiFetch, refusal, withSearch } from '../../../../../../lib/api';
import { underPartner, type SearchParams } from '../../../../../../lib/partner-read';
import type { AppHistoryDto, RecordPage } from '../../../../../../lib/partner-records';
import { listQueryFrom } from '../../../../../../lib/stores';

export default adminScreen('/partners/:partnerId/apps/:appId/history', async function PartnerAppHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ partnerId: string; appId: string }>;
  searchParams: SearchParams;
}) {
  const { partnerId, appId } = await params;
  let events: RecordPage<AppHistoryDto>;
  try {
    const path = underPartner(partnerId, `/apps/${encodeURIComponent(appId)}/history`);
    events = (await apiFetch<RecordPage<AppHistoryDto>>(withSearch(path, listQueryFrom(await searchParams)))).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="nav.partner.app.history" {...refusal(error)} />;
  }
  return <PartnerAppHistory events={events} />;
});
