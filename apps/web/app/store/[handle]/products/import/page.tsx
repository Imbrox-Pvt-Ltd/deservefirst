/**
 * Web · app/store/[handle]/products/import/page.tsx
 * Where a merchant brings a catalogue in from another store (**B17-009**).
 *
 * Its own screen rather than a dialog on the list: the result is a table of
 * lines with reasons, and a dialog either truncates that or becomes a screen
 * with a shadow behind it.
 * Layer: web.
 */

import { ProductImport } from '../../../../../components/ProductImport';
import { adminScreen } from '../../../../../lib/admin-screen';

export default adminScreen('/store/:handle/products/import', async function ProductImportPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  return <ProductImport handle={handle} />;
});
