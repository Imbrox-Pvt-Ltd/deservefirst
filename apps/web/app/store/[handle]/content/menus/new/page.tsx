/**
 * Web · app/store/[handle]/content/menus/new/page.tsx
 * A new menu, in the same editor as an existing one.
 * Layer: web.
 */

import { MenuEditor } from '../../../../../../components/MenuEditor';
import { currentSession } from '../../../../../../lib/stores';

export default async function NewMenu({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const session = await currentSession();
  return (
    <MenuEditor
      handle={handle}
      menu={null}
      canManage={session?.permissions.includes('content.manage') ?? false}
    />
  );
}
