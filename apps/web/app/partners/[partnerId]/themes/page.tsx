/**
 * Web · app/partners/[partnerId]/themes/page.tsx
 * The themes this partner offers (gap B03-003).
 *
 * Not the store theme editor. `/store/{handle}/themes` is a merchant editing
 * what their storefront runs; this is an agency's catalogue.
 * Layer: web.
 */

import { PartnerThemes } from '../../../../components/PartnerThemes';

export default async function PartnerThemesPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  return <PartnerThemes partnerId={partnerId} />;
}
