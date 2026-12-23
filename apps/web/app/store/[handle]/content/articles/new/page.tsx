/**
 * Web · app/store/[handle]/content/articles/new/page.tsx
 * Add blog post: the editor with nothing in it. No record exists until Save.
 * Layer: web.
 */

import { BlogPostEditor } from '../../../../../../components/BlogPostEditor';
import {
  allBlogs, alternateTemplates, staffAuthors, storeClock, usedTags,
} from '../../../../../../lib/content-admin-read';
import { currentSession } from '../../../../../../lib/stores';

export default async function NewPostPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const [blogs, authors, tags, templates, clock, session] = await Promise.all([
    allBlogs(), staffAuthors(), usedTags(), alternateTemplates('article'), storeClock(), currentSession(),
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
      viewerId={session?.userId}
    />
  );
}
