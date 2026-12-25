/**
 * Web · app/platform/reviews/page.tsx
 * A failed read is an error here, never an empty list.
 * Layer: web.
 */

import { PlatformLoadError } from '../../../components/platform/PlatformLoadError';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../lib/api';
import { ScopeReviewQueue } from '../../../components/ScopeReviewQueue';
import { keepOpen } from '../../../lib/keep-open';
import type { ScopeReviewDto } from '../../../lib/types';

export default adminScreen('/platform/reviews', keepOpen(async function PlatformScopeReviewQueuePage() {
  let data: ScopeReviewDto[];
  try {
    data = (await apiFetch<ScopeReviewDto[]>('/platform/app-reviews')).data;
  } catch (error) {
    return (
      <PlatformLoadError titleKey="page.scopeRequests" resourceKey="platform.resource.reviews" error={refusal(error)} />
    );
  }

  return <ScopeReviewQueue queue={data} />;
}));
