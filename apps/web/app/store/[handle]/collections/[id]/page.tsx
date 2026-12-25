/**
 * Web · app/store/[handle]/collections/[id]/page.tsx
 * The condition builder. Uses the module's own detail endpoint because the
 * generic reader returns rules as opaque JSON columns rather than the shape the
 * builder edits.
 * Layer: web.
 */

import { CollectionDetail } from '../../../../../components/CollectionDetail';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import type {
  CollectionDto,
  CollectionSeoDto,
  ProductTranslationsDto,
} from '../../../../../lib/types';

export default adminScreen('/store/:handle/collections/:id', keepOpen(async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const response = await apiFetch<CollectionDto>(`/catalog/collections/${id}/detail`);
    /**
     * The search listing, fetched separately because the detail endpoint does
     * not carry it — the two are edited separately on purpose, and the SEO read
     * also returns the server-built preview the panel shows.
     *
     * A failure here is not a failure of the screen: the collection still
     * loads and the SEO section is simply absent, rather than the whole page
     * becoming an error because a satellite table did not answer.
     */
    const seo = await apiFetch<CollectionSeoDto>(`/catalog/collections/${id}/seo`).catch(
      () => null,
    );
    /**
     * The store's languages and this collection's text in the first of them
     * (**B53-005**), on the same terms as the listing above.
     */
    const translations = await apiFetch<ProductTranslationsDto>(
      `/catalog/collections/${id}/translations`,
    )
      .then((result) => result.data)
      .catch(() => null);
    return (
      <CollectionDetail
        handle={handle}
        collection={response.data}
        seo={seo?.data ?? null}
        /**
         * The store's languages and this collection's text (**B53-005**). A
         * failure costs the panel, not the screen.
         */
        translations={translations}
      />
    );
  } catch (error) {
    const notFound = isNotFound(error);
    return (
      <ErrorState
        pageTitle="nav.store.collections"
        backUrl={`/store/${handle}/collections`}
        tone={notFound ? 'warning' : 'critical'}
        title={notFound ? 'error.notFound' : 'error.load'}
        resource="error.resource.collection"
        {...refusal(error)}
        {...(notFound ? { message: 'error.notFound.body', messageValues: undefined } : {})}
      />
    );
  }
}));
