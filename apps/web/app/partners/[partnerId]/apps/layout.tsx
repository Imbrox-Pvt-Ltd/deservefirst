/**
 * Web · app/partners/[partnerId]/apps/layout.tsx
 * The screens of one app, closed together while apps are switched off.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { SectionNotAvailable } from '../../../../components/SectionNotAvailable';
import { moduleIsOff } from '../../../../lib/shell-modules';

export default async function PartnerAppsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  if (await moduleIsOff(partnerId, 'apps')) return <SectionNotAvailable titleKey="nav.partner.apps" />;
  return children;
}
