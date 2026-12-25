/**
 * Web · app/partners/page.tsx
 * Choose which agency you are working inside, or start one.
 * Layer: web.
 */

import { SessionUnreadable } from '../../components/SessionUnreadable';
import { adminScreen } from '../../lib/admin-screen';
import { apiFetch, isUnauthenticated } from '../../lib/api';
import { PartnerPicker } from '../../components/PartnerPicker';
import { keepOpen } from '../../lib/keep-open';
import type { PartnerSummaryDto } from '../../lib/types';

export default adminScreen('/partners', keepOpen(async function PartnersPage() {
  let partners: PartnerSummaryDto[] = [];
  try {
    partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
  } catch (error) {
    // Not an empty list: these screens would offer to create an account, or say
    // this one is not theirs. A 401 is sent to sign-in by the page above.
    if (!isUnauthenticated(error)) {
      return <SessionUnreadable error={error} resourceKey="error.resource.partners" />;
    }
  }

  return <PartnerPicker partners={partners} />;
}));
