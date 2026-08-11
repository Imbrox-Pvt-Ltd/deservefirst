/**
 * Catalog · infrastructure/product-image.writer.ts
 * Bringing a product's photograph across from the store being left (**B47-002**).
 *
 * Three things happen and each belongs to somebody else, which is why this is a
 * small adapter rather than a service: `core/net` decides whether the URL may
 * be fetched at all, the files module decides how bytes are stored and what
 * they may be, and this writes the row that ties the result to a product.
 *
 * `product_images` is the last table in this family with the shape the SEO
 * satellites and `products_tags` had before their batches: the storefront has
 * read it since the drops were written, and nothing in the API ever wrote a
 * row. An imported catalogue therefore arrived with every product showing the
 * theme's placeholder.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import { fetchRemoteFile, RemoteFetchRefused } from '../../../core/net';
import { Query, now } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';

const TABLE = 'product_images';

/**
 * What an imported image may be.
 *
 * Narrower than the files module's own allowlist, deliberately: that list
 * includes PDFs, CSVs and MP4s because a merchant uploading to their media
 * library may legitimately want any of them. An `Image Src` column that returns
 * a PDF is a wrong URL, not a video the merchant chose, and accepting it would
 * put a document where a photograph belongs.
 */
const IMPORTABLE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];

/**
 * Smaller than the files module's 20 MB.
 *
 * A product photograph is under a megabyte in any real catalogue, and this is
 * the one place where the bytes arrive from a server nobody here controls: the
 * cap is a limit on what a stranger can make this process hold, not a
 * judgement about the merchant's file.
 */
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export interface ImageStore {
  upload(command: { name: string; mimeType: string; body: Buffer; alt: string }): Promise<{ url: string }>;
}

export class ProductImageWriter {
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    private readonly files: ImageStore,
  ) {
    this.query = new Query(executor, dialect, { storeScopedTables: [TABLE] });
  }

  /**
   * Fetches the photograph, stores it, and points the product at it.
   *
   * The refusal from `fetchRemoteFile` is re-thrown as-is: it already says
   * something a merchant can act on — "that address is this server itself",
   * "that address answered 404" — and wrapping it in "image import failed"
   * would replace the useful sentence with a useless one.
   */
  async attach(input: { productId: string; url: string; alt: string }): Promise<void> {
    const storeId = requireStoreContext('catalog.productImages').storeId as StoreId;

    const remote = await fetchRemoteFile(input.url, {
      maxBytes: MAX_IMAGE_BYTES,
      allowedMimeTypes: IMPORTABLE_IMAGE_TYPES,
    }).catch((error: unknown) => {
      if (error instanceof RemoteFetchRefused) throw new Error(error.message);
      throw error;
    });

    const stored = await this.files.upload({
      name: fileNameFor(remote.url, remote.mimeType),
      mimeType: remote.mimeType,
      body: remote.body,
      alt: input.alt,
    });

    /**
     * The row carries the URL the files module produced, not the merchant's
     * original. The point of the fetch is that the bytes stop depending on the
     * old store — a row pointing back at it would leave the storefront
     * hotlinking a site that is about to be turned off.
     */
    const position = await this.nextPosition(input.productId);
    await this.query.table(TABLE).insert([
      {
        id: randomUUID(),
        store_id: storeId,
        product_id: input.productId,
        src: stored.url,
        alt: input.alt,
        position,
        created_at: now(),
        updated_at: now(),
        version: 1,
      },
    ]);
  }

  /** Images are ordered; a second one goes after the first rather than beside it. */
  private async nextPosition(productId: string): Promise<number> {
    const rows = await this.query
      .table<{ position: number | null }>(TABLE)
      .select('position')
      .where('product_id', productId)
      .whereNull('deleted_at')
      .get();

    return rows.reduce((highest, row) => Math.max(highest, Number(row.position ?? 0)), 0) + 1;
  }
}

/**
 * A name for the stored file, from the URL it came from.
 *
 * The last path segment when there is one, because a merchant looking at their
 * media library recognises `linen-shirt-front.jpg` and not a uuid. Sanitised
 * rather than trusted: this string reaches a storage key, and a name carrying
 * slashes or `..` is how a key climbs out of its own directory.
 */
function fileNameFor(url: string, mimeType: string): string {
  const extension = mimeType.split('/')[1] ?? 'jpg';
  const last = new URL(url).pathname.split('/').pop() ?? '';
  const cleaned = last.replace(/[^A-Za-z0-9._-]/g, '').replace(/^\.+/, '');

  return cleaned === '' || !cleaned.includes('.') ? `imported-image.${extension}` : cleaned;
}
