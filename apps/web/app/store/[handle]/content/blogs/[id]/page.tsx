/**
 * Web · app/store/[handle]/content/blogs/[id]/page.tsx
 * One blog: what it is called, where it lives, and what it is called in the
 * store's other languages (**B55-005**).
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { BlogDetail } from '../../../../../../components/BlogDetail';
import { ErrorState } from '../../../../../../components/ErrorState';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import type { BlogRecord } from '../../../../../../lib/content-admin';
import { allBlogs, alternateTemplates, contentRights, customFields, postsIn } from '../../../../../../lib/content-admin-read';
import type { PageSeoDto, ProductTranslationsDto } from '../../../../../../lib/types';

export default async function BlogDetailPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const response = await apiFetch<BlogRecord>(`/content/blogs/${id}`);

    /**
     * The store's languages and this blog's title in the first of them. A
     * failure costs the panel, not the screen — the same rule every other
     * satellite read on this platform follows.
     */
    const translations = await apiFetch<ProductTranslationsDto>(
      `/content/blogs/${id}/translations`,
    )
      .then((result) => result.data)
      .catch(() => null);

    const [seo, templates, blogs, rights, fields, postCount] = await Promise.all([
      apiFetch<PageSeoDto>(`/content/blogs/${id}/seo`).then((r) => r.data).catch(() => null),
      alternateTemplates('blog'),
      allBlogs(),
      contentRights(),
      customFields('blog', id),
      postsIn(id),
    ]);

    return (
      <BlogDetail
        key={id}
        handle={handle}
        blog={response.data}
        seo={seo}
        templates={templates}
        others={blogs.filter((blog) => blog.id !== id)}
        postCount={postCount}
        translations={translations}
        rights={rights}
        fields={fields}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.blogs"
        backUrl={`/store/${handle}/content/blogs`}
        title="error.load"
        resource="error.resource.blog"
        {...refusal(error)}
      />
    );
  }
}
