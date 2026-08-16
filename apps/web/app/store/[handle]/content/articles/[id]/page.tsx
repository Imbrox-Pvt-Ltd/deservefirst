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
import type {
  BlogPostDto,
  BlogPostSeoDto,
  ProductTranslationsDto,
} from '../../../../../../lib/types';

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
    /**
     * The store's languages and this post's text in the first of them
     * (**B54-005**), on the same terms as the listing above.
     */
    const translations = await apiFetch<ProductTranslationsDto>(
      `/content/blog_posts/${id}/translations`,
    )
      .then((result) => result.data)
      .catch(() => null);

    return (
      <BlogPostEditor
        handle={handle}
        post={response.data}
        seo={seo?.data ?? null}
        translations={translations}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.blogPosts"
        title="error.load"
        resource="error.resource.post"
        message={error instanceof Error ? error.message : 'error.unknown'}
        backUrl={storePaths.articles(handle)}
      />
    );
  }
}
