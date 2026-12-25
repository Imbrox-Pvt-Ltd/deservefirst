/**
 * Web · app/store/[handle]/customers/new/page.tsx
 * New customer — rendered from the shared create-form declaration.
 * Layer: web.
 */

import { CreateForm } from '../../../../../components/CreateForm';
import { adminScreen } from '../../../../../lib/admin-screen';

export default adminScreen('/store/:handle/customers/new', async function NewPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <CreateForm kind="customer" handle={handle} />;
});
