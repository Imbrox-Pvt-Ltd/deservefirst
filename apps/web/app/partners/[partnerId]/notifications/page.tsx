/**
 * Web · app/partners/[partnerId]/notifications/page.tsx
 * What others decided about this organization.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PartnerNotices } from '../../../../components/partners/PartnerNotices';
import { adminScreen } from '../../../../lib/admin-screen';
import { refusal } from '../../../../lib/api';
import { recordPage, type SearchParams } from '../../../../lib/partner-read';
import type { PartnerNoticeDto, RecordPage } from '../../../../lib/partner-records';

export default adminScreen('/partners/:partnerId/notifications', async function PartnerNotificationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ partnerId: string }>;
  searchParams: SearchParams;
}) {
  const { partnerId } = await params;
  let notices: RecordPage<PartnerNoticeDto>;
  try {
    notices = await recordPage<PartnerNoticeDto>(partnerId, '/auth/notifications', searchParams);
  } catch (error) {
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="chrome.notifications" {...refusal(error)} />;
  }
  return <PartnerNotices partnerId={partnerId} notices={notices} />;
});
