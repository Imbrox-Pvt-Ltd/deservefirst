/**
 * Web · app/store/[handle]/content/menus/new/page.tsx
 * A new menu, in the same editor as an existing one.
 * Layer: web.
 */

import { MenuEditor } from '../../../../../../components/MenuEditor';
import { contentRightsFrom, rightsOver } from '../../../../../../lib/content-admin';
import { currentSession } from '../../../../../../lib/stores';

export default async function NewMenu({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const session = await currentSession();
  const rights = rightsOver(contentRightsFrom(session?.permissions), 'always');
  return (
    <MenuEditor
      handle={handle}
      menu={null}
      canManage={rights.manage}
      locked={rights.locked}
    />
  );
}
