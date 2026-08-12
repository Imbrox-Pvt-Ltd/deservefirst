/**
 * Web · app/store/[handle]/pages/[id]/page.tsx
 * One page, at the reference admin's own URL.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../components/ErrorState';
import {
  PageEditor,
  type PageHistoryEntry,
  type PageRevisionEntry,
} from '../../../../../components/PageEditor';
import { apiFetch, isNotFound } from '../../../../../lib/api';
import type {
  FileDto,
  PageDto,
  PageSeoDto,
  ProductTranslationsDto,
} from '../../../../../lib/types';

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

    /**
     * The search listing. A failure here must not stop the page opening — the
     * editor works without the panel, and a merchant fixing a typo should not
     * be blocked by it.
     */
    let seo: PageSeoDto | undefined;
    try {
      seo = (await apiFetch<PageSeoDto>(`/content/pages/${id}/seo`)).data;
    } catch {
      seo = undefined;
    }

    /**
     * The page's recorded edits. Same rule as the two reads above: history is
     * worth showing and never worth blocking an edit for.
     */
    let history: PageHistoryEntry[] = [];
    try {
      history = [...(await apiFetch<PageHistoryEntry[]>(`/content/pages/${id}/history`)).data];
    } catch {
      history = [];
    }

    /** Saved versions. Same rule again: worth showing, never worth blocking an edit for. */
    let revisions: PageRevisionEntry[] = [];
    try {
      revisions = [...(await apiFetch<PageRevisionEntry[]>(`/content/pages/${id}/revisions`)).data];
    } catch {
      revisions = [];
    }

    /**
     * The store's languages and this page's text in the first of them
     * (**B54-005**). Same rule as the reads above: worth showing, never worth
     * blocking an edit for.
     */
    let translations: ProductTranslationsDto | null = null;
    try {
      translations = (
        await apiFetch<ProductTranslationsDto>(`/content/pages/${id}/translations`)
      ).data;
    } catch {
      translations = null;
    }

    return (
      <PageEditor
        handle={handle}
        page={response.data}
        images={images}
        seo={seo}
        history={history}
        revisions={revisions}
        translations={translations}
      />
    );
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
