/**
 * Web · app/partners/[partnerId]/themes/page.tsx
 * The themes this partner offers (gap B03-003).
 *
 * Not the store theme editor. `/store/{handle}/themes` is a merchant editing
 * what their storefront runs; this is an agency's catalogue.
 * Layer: web.
 */

import { PartnerThemes } from '../../../../components/PartnerThemes';
import { SectionNotAvailable } from '../../../../components/SectionNotAvailable';
import { adminScreen } from '../../../../lib/admin-screen';
import { moduleIsOff } from '../../../../lib/shell-modules';

export default adminScreen('/partners/:partnerId/themes', async function PartnerThemesPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  if (await moduleIsOff(partnerId, 'distribution')) return <SectionNotAvailable titleKey="themes.title" />;
  return <PartnerThemes partnerId={partnerId} />;
});
