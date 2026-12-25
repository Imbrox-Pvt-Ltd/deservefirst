/**
 * Web · app/store/[handle]/requests/new/page.tsx
 * New request — rendered from the shared create-form declaration.
 * Layer: web.
 */

import { CreateForm } from '../../../../../components/CreateForm';
import { adminScreen } from '../../../../../lib/admin-screen';

export default adminScreen('/store/:handle/requests/new', async function NewPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <CreateForm kind="request" handle={handle} />;
});
