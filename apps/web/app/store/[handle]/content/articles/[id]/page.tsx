/**
 * Web · app/store/[handle]/content/articles/[id]/page.tsx
 * One blog post.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { storePaths } from '@deservefirst/contracts';

import { KeepScreen } from '../../../../../../components/KeepScreen';
import { BlogPostEditor } from '../../../../../../components/BlogPostEditor';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import type { PostRecord, SavedRevision } from '../../../../../../lib/content-admin';
import {
  allBlogs, alternateTemplates, contentRights, customFields, frequentTags, staffAuthors,
} from '../../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../../lib/keep-open';
import { partReader, type Part } from '../../../../../../lib/part-read';
import { storeClock } from '../../../../../../lib/store-clock';
import { currentSession } from '../../../../../../lib/stores';
import type { BlogPostSeoDto, ProductTranslationsDto } from '../../../../../../lib/types';
import { isNoAnswer } from '../../../../../../lib/unreachable';

export default adminScreen('/store/:handle/content/articles/:id', keepOpen(async function BlogPostDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const { data: post } = await apiFetch<PostRecord>(`/content/blog_posts/${id}/detail`);
    // The rest costs its own control when it fails, never the screen.
    const parts = partReader();
    const read = <T,>(part: Part) => parts.read<T>(part, `/content/blog_posts/${id}/${part}`);
    const [seo, translations, revisions, blogs, authors, tags, templates, clock, rights, session, fields] = await Promise.all([
      read<BlogPostSeoDto>('seo'),
      read<ProductTranslationsDto>('translations'),
      read<readonly SavedRevision[]>('revisions'),
      allBlogs(), staffAuthors(), frequentTags(), alternateTemplates('article'), storeClock(),
      contentRights(), currentSession(), customFields('article', id),
    ]);

    return (
      <KeepScreen
        screen={
          <BlogPostEditor
            key={id}
            handle={handle}
            post={post}
            seo={seo}
            translations={translations}
            blogs={blogs}
            authors={authors}
            tags={tags}
            templates={templates}
            clock={clock}
            rights={rights}
            revisions={revisions ?? []}
            viewerId={session?.userId}
            fields={fields}
            unread={parts.unread}
          />
        }
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <KeepScreen
        refused={!isNoAnswer(error)}
        instead={
          <ErrorState
            pageTitle="nav.store.blogPosts"
            title="error.load"
            resource="error.resource.post"
            {...refusal(error)}
            backUrl={storePaths.articles(handle)}
          />
        }
      />
    );
  }
}));
