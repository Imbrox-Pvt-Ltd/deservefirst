/**
 * Web · app/store/[handle]/content/blogs/new/page.tsx
 * Add blog: the blog form with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { KeepScreen } from '../../../../../../components/KeepScreen';
import { SessionUnreadable } from '../../../../../../components/SessionUnreadable';
import { BlogDetail } from '../../../../../../components/BlogDetail';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { alternateTemplates, contentRights, customFields } from '../../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../../lib/keep-open';
import { readSession } from '../../../../../../lib/stores';

export default adminScreen('/store/:handle/content/blogs/new', keepOpen(async function NewBlogPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <KeepScreen instead={<SessionUnreadable error={read.error} />} />;
  const rights = await contentRights();
  if (!rights.publish) {
    return (
      <ErrorState
        pageTitle="cms.blogs.add"
        title="cms.readOnly.title"
        message="access.denied.permissionMissing"
        messageValues={{ permission: 'content.publish' }}
        backUrl={`/store/${handle}/content/blogs`}
      />
    );
  }
  return (
    <KeepScreen
      screen={
        <BlogDetail
          key="new"
          handle={handle}
          blog={null}
          templates={await alternateTemplates('blog')}
          rights={rights}
          fields={await customFields('blog')}
        />
      }
    />
  );
}));
