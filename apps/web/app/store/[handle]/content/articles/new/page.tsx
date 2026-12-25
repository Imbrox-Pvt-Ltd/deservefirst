/**
 * Web · app/store/[handle]/content/articles/new/page.tsx
 * Add blog post: the editor with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { storePaths } from '@deservefirst/contracts';

import { KeepScreen } from '../../../../../../components/KeepScreen';
import { SessionUnreadable } from '../../../../../../components/SessionUnreadable';
import { BlogPostEditor } from '../../../../../../components/BlogPostEditor';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import {
  allBlogs, alternateTemplates, contentRights, customFields, frequentTags, staffAuthors,
} from '../../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../../lib/keep-open';
import { storeClock } from '../../../../../../lib/store-clock';
import { readSession } from '../../../../../../lib/stores';

export default adminScreen('/store/:handle/content/articles/new', keepOpen(async function NewPostPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <KeepScreen instead={<SessionUnreadable error={read.error} />} />;
  const rights = await contentRights();
  if (!rights.manage) {
    return (
      <ErrorState
        pageTitle="articles.add"
        title="cms.readOnly.title"
        message="access.denied.permissionMissing"
        messageValues={{ permission: 'content.manage' }}
        backUrl={storePaths.articles(handle)}
      />
    );
  }
  const [blogs, authors, tags, templates, clock, fields] = await Promise.all([
    allBlogs(), staffAuthors(), frequentTags(), alternateTemplates('article'), storeClock(),
    customFields('article'),
  ]);

  return (
    <KeepScreen
      screen={
        <BlogPostEditor
          key="new"
          handle={handle}
          post={null}
          blogs={blogs}
          authors={authors}
          tags={tags}
          templates={templates}
          clock={clock}
          rights={rights}
          viewerId={read.kind === 'session' ? read.session.userId : undefined}
          fields={fields}
        />
      }
    />
  );
}));
