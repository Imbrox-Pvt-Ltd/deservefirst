/**
 * Web · app/store/[handle]/pages/new/page.tsx
 * Add page: the editor with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { storePaths } from '@deservefirst/contracts';

import { KeepScreen } from '../../../../../components/KeepScreen';
import { SessionUnreadable } from '../../../../../components/SessionUnreadable';
import { ErrorState } from '../../../../../components/ErrorState';
import { PageEditor } from '../../../../../components/PageEditor';
import { adminScreen } from '../../../../../lib/admin-screen';
import { alternateTemplates, contentRights, customFields } from '../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../lib/keep-open';
import { storeClock } from '../../../../../lib/store-clock';
import { readSession } from '../../../../../lib/stores';

export default adminScreen('/store/:handle/pages/new', keepOpen(async function NewPagePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <KeepScreen instead={<SessionUnreadable error={read.error} />} />;
  const rights = await contentRights();
  if (!rights.manage) {
    return (
      <ErrorState
        pageTitle="pages.add"
        title="cms.readOnly.title"
        message="access.denied.permissionMissing"
        messageValues={{ permission: 'content.manage' }}
        backUrl={storePaths.pages(handle)}
      />
    );
  }
  const [templates, clock, fields] = await Promise.all([
    alternateTemplates('page'), storeClock(), customFields('page'),
  ]);
  return (
    <KeepScreen
      screen={
        <PageEditor
          key="new"
          handle={handle}
          page={null}
          templates={templates}
          clock={clock}
          rights={rights}
          fields={fields}
        />
      }
    />
  );
}));
