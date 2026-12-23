/**
 * Web · app/store/[handle]/content/articles/new/page.tsx
 * Add blog post: the editor with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { storePaths } from '@deservefirst/contracts';

import { BlogPostEditor } from '../../../../../../components/BlogPostEditor';
import { ErrorState } from '../../../../../../components/ErrorState';
import {
  allBlogs, alternateTemplates, contentRights, customFields, staffAuthors, usedTags,
} from '../../../../../../lib/content-admin-read';
import { storeClock } from '../../../../../../lib/store-clock';
import { currentSession } from '../../../../../../lib/stores';

export default async function NewPostPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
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
  const [blogs, authors, tags, templates, clock, session, fields] = await Promise.all([
    allBlogs(), staffAuthors(), usedTags(), alternateTemplates('article'), storeClock(), currentSession(),
    customFields('article'),
  ]);

  return (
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
      viewerId={session?.userId}
      fields={fields}
    />
  );
}
