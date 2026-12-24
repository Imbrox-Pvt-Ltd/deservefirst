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
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import type { PostRecord, SavedRevision } from '../../../../../../lib/content-admin';
import {
  allBlogs, alternateTemplates, contentRights, customFields, staffAuthors, usedTags,
} from '../../../../../../lib/content-admin-read';
import { storeClock } from '../../../../../../lib/store-clock';
import { currentSession } from '../../../../../../lib/stores';
import type { BlogPostSeoDto, ProductTranslationsDto } from '../../../../../../lib/types';
import { isNoAnswer } from '../../../../../../lib/unreachable';

export default async function BlogPostDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const { data: post } = await apiFetch<PostRecord>(`/content/blog_posts/${id}/detail`);
    // The rest costs its own control when it fails, never the screen.
    const [seo, translations, revisions, blogs, authors, tags, templates, clock, rights, session, fields] = await Promise.all([
      apiFetch<BlogPostSeoDto>(`/content/blog_posts/${id}/seo`).then((r) => r.data).catch(() => null),
      apiFetch<ProductTranslationsDto>(`/content/blog_posts/${id}/translations`)
        .then((r) => r.data)
        .catch(() => null),
      apiFetch<readonly SavedRevision[]>(`/content/blog_posts/${id}/revisions`)
        .then((r) => r.data)
        .catch(() => []),
      allBlogs(), staffAuthors(), usedTags(), alternateTemplates('article'), storeClock(),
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
            revisions={revisions}
            viewerId={session?.userId}
            fields={fields}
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
}
