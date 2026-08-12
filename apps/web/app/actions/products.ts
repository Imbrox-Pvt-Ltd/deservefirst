'use server';

/**
 * Web · app/actions/products.ts
 * Server actions for product writes. They run on the server, so the API is
 * reached without exposing it to the browser and without a CORS surface — and
 * the store scope is decided here rather than trusted from the client.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type {
  ProductDto,
  ProductHistoryEntryDto,
  ProductImportReportDto,
  ProductMetafieldsDto,
  ProductSeoDto,
  ProductTranslationsDto,
} from '../../lib/types';

export interface ActionResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
  /**
   * The refusal's catalogue key and values (§4.9.4 / §9.24).
   *
   * A screen renders `t(reason, params)` when they are here and falls back to
   * `error` when they are not — so migrating a refusal is a change in one
   * module rather than in every screen that can show it.
   */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
  /** Set when the write lost a race; the screen offers to reload rather than retry. */
  readonly conflict?: boolean;
}


/** Maps API failures onto something a screen can act on. */
function toResult<T>(error: unknown): ActionResult<T> {
  if (error instanceof ApiError) {
    return {
      ok: false,
      error: error.message,
      conflict: error.code === 'conflict',
    };
  }
  return { ok: false, error: error instanceof Error ? error.message : 'Unknown error' };
}

export async function saveProduct(
  handle: string,
  input: {
    id: string;
    version: number;
    title: string;
    description: string;
    handle: string;
    status: ProductDto['status'];
    vendor: string | null;
    productType: string | null;
    price: { amount: string; currency: string };
  },
): Promise<ActionResult<ProductDto>> {
  try {
    const response = await apiFetch<ProductDto>(
      `/catalog/products/${input.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          // The version we read is sent back; the server refuses the write if
          // someone else moved it on in the meantime.
          version: input.version,
          title: input.title,
          description: input.description,
          handle: input.handle,
          status: input.status,
          vendor: input.vendor,
          productType: input.productType,
          price: input.price,
        }),
      },
    );

    revalidatePath(`/store/${handle}/products`);
    revalidatePath(`/store/${handle}/products/${input.id}`);
    return { ok: true, data: response.data };
  } catch (error) {
    return toResult<ProductDto>(error);
  }
}

export async function createProduct(
  handle: string,
  input: {
    title: string;
    description?: string;
    price: { amount: string; currency: string };
  },
): Promise<ActionResult<ProductDto>> {
  try {
    const response = await apiFetch<ProductDto>(
      '/catalog/products',
      { method: 'POST', body: JSON.stringify(input) },
    );
    revalidatePath(`/store/${handle}/products`);
    return { ok: true, data: response.data };
  } catch (error) {
    return toResult<ProductDto>(error);
  }
}

export async function publishProduct(
  handle: string,
  id: string,
  version: number,
): Promise<ActionResult<ProductDto>> {
  try {
    const response = await apiFetch<ProductDto>(
      `/catalog/products/${id}/publish`,
      { method: 'POST', body: JSON.stringify({ version, channels: ['online-store'] }) },
    );
    revalidatePath(`/store/${handle}/products/${id}`);
    return { ok: true, data: response.data };
  } catch (error) {
    return toResult<ProductDto>(error);
  }
}

/**
 * Archives a product — which means setting its STATUS, not deleting it.
 *
 * This used to send `DELETE`, a soft delete that left `status` untouched. So a
 * product a merchant "archived" never reached the Archived view, the screen's
 * own promise that it could be brought back from there was false, and the only
 * record of what happened was a `deleted_at` no screen reads. The status field
 * has had an `archived` value the whole time; nothing was setting it.
 *
 * Takes the version, because every other write does: archiving a product
 * somebody else has since edited should be refused rather than applied to a
 * copy of the record this screen last saw.
 */
export async function archiveProduct(
  handle: string,
  id: string,
  version: number,
): Promise<ActionResult<ProductDto>> {
  const result = await write(handle, `/${id}`, 'PATCH', { version, status: 'archived' });
  if (result.ok) revalidatePath(`/store/${handle}/products/${id}`);
  return result;
}

/** Sends a write to the catalog's product surface and revalidates the screens. */
async function write(
  handle: string,
  path: string,
  method: 'PUT' | 'PATCH',
  body: Record<string, unknown>,
): Promise<ActionResult<ProductDto>> {
  try {
    const response = await apiFetch<ProductDto>(
      `/catalog/products${path}`,
      { method, body: JSON.stringify(body) },
    );
    revalidatePath(`/store/${handle}/products`);
    return { ok: true, data: response.data };
  } catch (error) {
    return toResult<ProductDto>(error);
  }
}

/** Replaces the option sets, regenerating the variant matrix server-side. */
export async function setProductOptions(
  handle: string,
  id: string,
  version: number,
  options: readonly { name: string; values: readonly string[] }[],
) {
  return write(handle, `/${id}/options`, 'PUT', { version, options });
}

/** Per-variant price, SKU and stock. Which variants exist is not editable here. */
export async function saveVariants(
  handle: string,
  id: string,
  version: number,
  variants: readonly {
    id: string;
    sku: string | null;
    price: { amount: string; currency: string };
    inventoryQuantity: number;
  }[],
) {
  return write(handle, `/${id}/variants`, 'PATCH', { version, variants });
}

/**
 * The product's search listing.
 *
 * **B41-005.** The panel has been on this screen since it was written, with a
 * preview built by the server from core's own fallback rules — and no save. A
 * merchant typed, watched the preview update, and lost it. This is the missing
 * half, and it deliberately mirrors `savePageSeo`: the same PATCH shape, the
 * same result type, the same revalidate. Two surfaces that behave differently
 * for the same job is how a merchant learns to trust neither.
 *
 * Empty strings travel as-is rather than being stripped here. The API turns
 * blank into null, which is what makes "clear this field" mean "go back to the
 * product's own description" — deciding that in two places would let the ends
 * disagree.
 */
export async function saveProductSeo(
  handle: string,
  productId: string,
  fields: {
    title: string | null;
    description: string | null;
    canonicalUrl: string | null;
    noIndex: boolean;
    noFollow: boolean;
  },
): Promise<ActionResult<ProductSeoDto>> {
  try {
    const response = await apiFetch<ProductSeoDto>(`/catalog/products/${productId}/seo`, {
      method: 'PATCH',
      body: JSON.stringify(fields),
    });
    revalidatePath(`/store/${handle}/products/${productId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not save the search listing.' };
  }
}

/**
 * Imports a catalogue from a CSV file (**B17-009**).
 *
 * The file's text, not a `File` — the browser reads what the merchant picked
 * and this posts the contents. The platform parses JSON and form bodies and
 * nothing else, and a multipart parser for one endpoint is a second thing to
 * get wrong (the files controller says the same).
 *
 * The report comes back whole, including the rows that were refused. It is not
 * an error result: a file with three bad rows out of two hundred **succeeded**,
 * and telling the merchant it failed would send them looking for a problem with
 * the import rather than with three rows.
 */
export async function importProducts(
  handle: string,
  csv: string,
): Promise<ActionResult<ProductImportReportDto>> {
  try {
    const response = await apiFetch<ProductImportReportDto>('/catalog/products/import', {
      method: 'POST',
      body: JSON.stringify({ csv }),
    });
    revalidatePath(`/store/${handle}/products`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'That file could not be imported.' };
  }
}

/**
 * Saves a product's custom fields (**B49-003**).
 *
 * Every value the panel holds, not just the changed ones: the API decides what
 * a blank means — clear the value rather than store an empty string — and
 * sending only the dirty ones would make "cleared" indistinguishable from
 * "not sent". The response is the STORED state, so a value the platform
 * normalised (`12.50` → `12.5`) is what the panel shows next.
 */
export async function saveProductMetafields(
  handle: string,
  productId: string,
  values: Record<string, string>,
): Promise<ActionResult<ProductMetafieldsDto>> {
  try {
    const response = await apiFetch<ProductMetafieldsDto>(
      `/catalog/products/${productId}/metafields`,
      { method: 'PATCH', body: JSON.stringify({ values }) },
    );
    revalidatePath(`/store/${handle}/products/${productId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Those custom fields could not be saved.' };
  }
}

/**
 * Leaves a note on a product (**B51-001**).
 *
 * The timeline panel has had a comment box since it was written and its Post
 * button called `() => {}`. The response is the whole history, so the panel
 * shows the note in its place among the changes rather than guessing where it
 * belongs.
 */
export async function commentOnProduct(
  handle: string,
  productId: string,
  message: string,
): Promise<ActionResult<readonly ProductHistoryEntryDto[]>> {
  try {
    const response = await apiFetch<readonly ProductHistoryEntryDto[]>(
      `/catalog/products/${productId}/comments`,
      { method: 'POST', body: JSON.stringify({ message }) },
    );
    revalidatePath(`/store/${handle}/products/${productId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'That comment could not be saved.' };
  }
}

/**
 * Saves this product's text in one language (**B51-004**).
 *
 * The whole panel for one locale, not a field at a time: a merchant translating
 * a product works down the card and presses save once, and a per-field write
 * would leave a half-translated product if the second call failed.
 *
 * The response is the stored state, so a field the merchant blanked comes back
 * cleared rather than as the empty string that was sent.
 */
export async function saveProductTranslations(
  handle: string,
  productId: string,
  locale: string,
  values: Record<string, string>,
): Promise<ActionResult<ProductTranslationsDto>> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/catalog/products/${productId}/translations`,
      { method: 'PATCH', body: JSON.stringify({ locale, values }) },
    );
    revalidatePath(`/store/${handle}/products/${productId}`);
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, error: 'Those translations could not be saved.' };
  }
}

/**
 * This product in another language (**B51-004**).
 *
 * Read from the browser rather than only on the server because switching
 * language is a read the merchant makes several times while working, and a full
 * page navigation to change a dropdown is how a translation in progress gets
 * lost.
 */
export async function readProductTranslations(
  productId: string,
  locale: string,
): Promise<ActionResult<ProductTranslationsDto>> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/catalog/products/${productId}/translations?locale=${encodeURIComponent(locale)}`,
    );
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Those translations could not be read.' };
  }
}
