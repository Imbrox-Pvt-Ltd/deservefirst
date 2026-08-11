/**
 * Web · app/store/[handle]/content/articles/[id]/page.tsx
 * One blog post.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { storePaths } from '@deservefirst/contracts';

import { BlogPostEditor } from '../../../../../../components/BlogPostEditor';
import { ErrorState } from '../../../../../../components/ErrorState';
import { apiFetch, isNotFound } from '../../../../../../lib/api';
import type { BlogPostDto, BlogPostSeoDto } from '../../../../../../lib/types';

export default async function BlogPostDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const response = await apiFetch<BlogPostDto>(`/content/blog_posts/${id}/detail`);
    /**
     * The search listing, read separately: the detail endpoint does not carry
     * it, and this read is also where the server-built preview comes from. A
     * failure leaves the editor working without the panel rather than turning
     * the whole screen into an error.
     */
    const seo = await apiFetch<BlogPostSeoDto>(`/content/blog_posts/${id}/seo`).catch(() => null);
    return <BlogPostEditor handle={handle} post={response.data} seo={seo?.data ?? null} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="Blog post"
        title="Could not load this post"
        message={error instanceof Error ? error.message : 'Unknown error'}
        backUrl={storePaths.articles(handle)}
      />
    );
  }
}
