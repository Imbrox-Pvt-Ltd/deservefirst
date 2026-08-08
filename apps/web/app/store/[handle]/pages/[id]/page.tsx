/**
 * Web · app/store/[handle]/pages/[id]/page.tsx
 * One page, at the reference admin's own URL.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../components/ErrorState';
import { PageEditor } from '../../../../../components/PageEditor';
import { apiFetch, isNotFound } from '../../../../../lib/api';
import type { FileDto, PageDto } from '../../../../../lib/types';

export default async function PageDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const response = await apiFetch<PageDto>(`/content/pages/${id}/detail`);

    /**
     * The store's images, for the body's image picker.
     *
     * A failure here must not stop the page opening: the editor works without
     * a picker, and a media library that is down is not a reason a merchant
     * cannot fix a typo.
     */
    let images: FileDto[] = [];
    try {
      const files = await apiFetch<FileDto[]>('/files/files?status=ready');
      images = files.data.filter((file) => file.mimeType.startsWith('image/'));
    } catch {
      images = [];
    }

    return <PageEditor handle={handle} page={response.data} images={images} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="Page"
        title="Could not load this page"
        message={error instanceof Error ? error.message : 'Unknown error'}
        hint="Is the API running? pnpm --filter @deservefirst/api start"
      />
    );
  }
}
