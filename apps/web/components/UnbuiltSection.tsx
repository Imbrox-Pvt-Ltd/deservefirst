'use client';

/**
 * Web · components/UnbuiltSection.tsx
 * The kit's screen for a section no module provides, for a page drawn on the server.
 * Layer: web.
 */

import { UnavailableSection } from '@deservefirst/ui';

export function UnbuiltSection({ title }: { readonly title: string }) {
  return <UnavailableSection title={title} />;
}
