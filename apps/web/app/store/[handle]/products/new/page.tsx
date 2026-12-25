/**
 * Web · app/store/[handle]/products/new/page.tsx
 * Add product — draft-on-enter into the full product editor (§3.11 / B17-001).
 * Layer: web.
 */

import { BeginCreate } from '../../../../../components/BeginCreate';
import { adminScreen } from '../../../../../lib/admin-screen';

export default adminScreen('/store/:handle/products/new', async function NewPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <BeginCreate kind="product" handle={handle} />;
});
