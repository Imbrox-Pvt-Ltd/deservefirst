/**
 * Web · app/store/[handle]/content/blogs/[id]/page.tsx
 * One blog: what it is called, where it lives, and what it is called in the
 * store's other languages (**B55-005**).
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { KeepScreen } from '../../../../../../components/KeepScreen';
import { BlogDetail } from '../../../../../../components/BlogDetail';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import type { BlogRecord } from '../../../../../../lib/content-admin';
import { allBlogs, alternateTemplates, contentRights, customFields, postsIn } from '../../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../../lib/keep-open';
import { partReader } from '../../../../../../lib/part-read';
import type { PageSeoDto, ProductTranslationsDto } from '../../../../../../lib/types';
import { isNoAnswer } from '../../../../../../lib/unreachable';

export default adminScreen('/store/:handle/content/blogs/:id', keepOpen(async function BlogDetailPage({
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
    const parts = partReader();
    const translations = await parts.read<ProductTranslationsDto>('translations', `/content/blogs/${id}/translations`);

    const [seo, templates, blogs, rights, fields, postCount] = await Promise.all([
      parts.read<PageSeoDto>('seo', `/content/blogs/${id}/seo`),
      alternateTemplates('blog'),
      allBlogs(),
      contentRights(),
      customFields('blog', id),
      postsIn(id),
    ]);

    return (
      <KeepScreen
        screen={
          <BlogDetail
            key={id}
            handle={handle}
            blog={response.data}
            seo={seo}
            templates={templates}
            others={blogs.filter((blog) => blog.id !== id)}
            translations={translations}
            rights={rights}
            postCount={postCount}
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
            pageTitle="error.page.blogs"
            backUrl={`/store/${handle}/content/blogs`}
            title="error.load"
            resource="error.resource.blog"
            {...refusal(error)}
          />
        }
      />
    );
  }
}));
