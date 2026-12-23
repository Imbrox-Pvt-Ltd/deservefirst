/**
 * Web · app/dashboard/[orgId]/apps/layout.tsx
 * The app screens need two modules, and go when either is switched off:
 * Developer is the dashboard they are part of, Apps holds the records.
 *
 * Here rather than in each of them, so the next app screen cannot forget.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { SectionNotAvailable } from '../../../../components/SectionNotAvailable';
import { moduleIsOff } from '../../../../lib/shell-modules';

export default async function DeveloperAppsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  if (await moduleIsOff(orgId, 'developer', 'apps')) {
    return <SectionNotAvailable titleKey="nav.developer.apps" />;
  }
  return children;
}
