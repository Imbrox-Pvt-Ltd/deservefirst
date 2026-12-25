/**
 * Web · app/store/[handle]/content/menus/new/page.tsx
 * A new menu, in the same editor as an existing one.
 * Layer: web.
 */

import { KeepScreen } from '../../../../../../components/KeepScreen';
import { SessionUnreadable } from '../../../../../../components/SessionUnreadable';
import { MenuEditor } from '../../../../../../components/MenuEditor';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { contentRightsFrom, rightsOver } from '../../../../../../lib/content-admin';
import { keepOpen } from '../../../../../../lib/keep-open';
import { readSession } from '../../../../../../lib/stores';

export default adminScreen('/store/:handle/content/menus/new', keepOpen(async function NewMenu({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <KeepScreen instead={<SessionUnreadable error={read.error} />} />;
  const permissions = read.kind === 'session' ? read.session.permissions : [];
  const rights = rightsOver(contentRightsFrom(permissions), 'always');
  return (
    <KeepScreen
      screen={
        <MenuEditor
          handle={handle}
          menu={null}
          canManage={rights.manage}
          locked={rights.locked}
        />
      }
    />
  );
}));
