'use client';

/**
 * Web · components/ScreenLoading.tsx
 * What stands in a frame while its screen is on its way. The `loading.tsx` of
 * every area leads here; they are drawn on the server, and the kit is not.
 * Layer: web.
 */

import { SkeletonPage } from '@deservefirst/ui';

export function ScreenLoading() {
  return <SkeletonPage />;
}
