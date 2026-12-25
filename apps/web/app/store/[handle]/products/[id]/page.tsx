/**
 * Web · app/store/[handle]/products/[id]/page.tsx
 * Product detail, built from the DetailScreen template plus the toolkit panels
 * the entity earned by declaration — tags, metafields, SEO, translations and
 * timeline all arrive without this screen implementing any of them (§12.1).
 * Layer: web.
 */

import { storeAddress } from '@deservefirst/config';
import { ErrorState } from '../../../../../components/ErrorState';
import { ProductDetail } from '../../../../../components/ProductDetail';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import type {
  ProductDto,
  ProductSeoDto,
  ProductMetafieldsDto,
  ProductHistoryEntryDto,
  ProductTranslationsDto,
} from '../../../../../lib/types';

export default adminScreen('/store/:handle/products/:id', keepOpen(async function ProductDetailPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const response = await apiFetch<ProductDto>(`/catalog/products/${id}/detail`);

    /**
     * The search listing, asked for separately (**B41-005**).
     *
     * Separate because it is SAVED separately — the same split pages have —
     * and because the response carries the server-built preview, so the panel
     * shows what core's own rules say the page will look like rather than a
     * second guess assembled in the browser.
     *
     * A failure here costs the merchant their SEO fields, not the product
     * screen: the panel opens on the derivation, which is what it showed
     * before this existed.
     */
    const seo = await apiFetch<ProductSeoDto>(`/catalog/products/${id}/seo`)
      .then((result) => result.data)
      .catch(() => null);

    /**
     * The store's custom-field definitions and this product's values
     * (**B49-003**). A failure leaves the screen working without the panel
     * rather than turning the product page into an error.
     */
    const metafields = await apiFetch<ProductMetafieldsDto>(
      `/catalog/products/${id}/metafields`,
    )
      .then((result) => result.data)
      .catch(() => null);

    /**
     * What has happened to this product (**B51-001**). A failure costs the
     * panel its entries, not the merchant their product screen.
     */
    const history = await apiFetch<readonly ProductHistoryEntryDto[]>(
      `/catalog/products/${id}/history`,
    )
      .then((result) => result.data)
      .catch(() => []);

    /**
     * The store's languages and this product's text in the first of them
     * (**B51-004**). Null on failure, which the panel reads as "we could not
     * ask" rather than "this store publishes in one language".
     */
    const translations = await apiFetch<ProductTranslationsDto>(
      `/catalog/products/${id}/translations`,
    )
      .then((result) => result.data)
      .catch(() => null);

    return (
      <ProductDetail
        storeAddress={storeAddress(handle, process.env)}
        handle={handle}
        product={response.data}
        seo={seo}
        metafields={metafields}
        history={history}
        translations={translations}
      />
    );
  } catch (error) {
    const notFound = isNotFound(error);
    return (
      <ErrorState
        pageTitle="nav.store.products"
        backUrl={`/store/${handle}/products`}
        tone={notFound ? 'warning' : 'critical'}
        title={notFound ? 'error.notFound' : 'error.load'}
        resource="error.resource.product"
        {...refusal(error)}
        {...(notFound ? { message: 'error.notFound.body', messageValues: undefined } : {})}
      />
    );
  }
}));
