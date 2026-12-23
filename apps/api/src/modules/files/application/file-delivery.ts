/**
 * Files · application/file-delivery.ts
 * Answering a public request for a file's bytes, sized if it asks to be.
 *
 * Anonymous and hot, so the original is served without the database: the key
 * says the type and the bytes say the version. Only a crop reads a row, for the
 * point the merchant chose, and only when one is about to be made.
 *
 * Making copies is bounded in three ways, because anybody may ask: two at a
 * time, a short queue behind them, and a fixed amount of memory for finished
 * ones. Past the queue the original is served — larger than asked for, and
 * still the right picture. Layer: application.
 */

import type { StoreId } from '@deservefirst/contracts';

import type { StorageProvider } from '../../../core/adapters';
import {
  assertObjectPath,
  contentTypeOf,
  isResizable,
  rangeOf,
  servingHeaders,
  variantFrom,
  versionOf,
  type FocalPoint,
  type ImageVariant,
  type VariantFormat,
} from '../domain';
import type { ImageEngine } from './ports';
import type { ServingGate } from './serving-gate';

const MAX_RUNNING = 2;
const MAX_WAITING = 32;
const CACHE_BYTES = 48 * 1024 * 1024;

export interface DeliveryRequest {
  readonly storeId: string;
  readonly key: string;
  readonly query: URLSearchParams;
  readonly accept?: string;
  readonly ifNoneMatch?: string;
  readonly range?: string;
}

export interface Delivery {
  readonly status: 200 | 206 | 304 | 404 | 416 | 503;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Buffer | null;
}

interface Copy {
  readonly body: Buffer;
  readonly focal: FocalPoint | null;
}

export class FileDelivery {
  private readonly finished = new Map<string, Buffer>();
  private held = 0;
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly pending = new Map<string, Promise<Buffer>>();

  constructor(
    private readonly storage: StorageProvider,
    private readonly engine: ImageEngine | null,
    private readonly focalPointOf: (storeId: string, key: string) => Promise<FocalPoint | null>,
    private readonly gate: ServingGate,
  ) {}

  /** Whether this install can make sized copies at all. */
  get resizes(): boolean {
    return this.engine !== null;
  }

  async deliver(request: DeliveryRequest): Promise<Delivery> {
    assertObjectPath(request.storeId, request.key);
    const state = await this.gate(request.storeId);
    if (state !== 'open') {
      // Never stored: a shared cache would go on refusing after it reopens.
      return {
        status: state === 'suspended' ? 503 : 404,
        headers: { 'Cache-Control': 'no-store', ...(state === 'suspended' ? { 'Retry-After': '3600' } : {}) },
        body: null,
      };
    }

    const original = await this.storage.get(request.storeId as StoreId, request.key);
    if (!original) {
      // Briefly, so a deleted file that returns under a CDN is not gone for a year.
      return { status: 404, headers: { 'Cache-Control': 'public, max-age=30' }, body: null };
    }

    const version = versionOf(original);
    const originalType = contentTypeOf(request.key);
    let body = original;
    let contentType = originalType;
    let variantTag: string | undefined;
    let revalidate = false;
    const extra: Record<string, string> = {};

    const asked = this.engine && isResizable(originalType) ? variantFrom(request.query) : null;
    if (asked) {
      const format = asked.format ?? negotiated(originalType, request.accept);
      if (asked.format === null) extra.Vary = 'Accept';
      const tag = [
        asked.width ?? '', asked.height ?? '', asked.crop ?? '', asked.padColor ?? '',
        format, asked.progressive ? 'p' : '',
      ].join('_');
      const copy = await this.copy(request, original, version, tag, { ...asked, format });
      if (copy) {
        body = copy.body;
        contentType = `image/${format}`;
        variantTag = copy.focal ? `${tag}_${copy.focal.x}.${copy.focal.y}` : tag;
      } else {
        extra.Vary = 'Accept';
      }
      // A focal point can move, and an original served in a copy's place must
      // not be kept as if it were the copy.
      revalidate = !copy || usesFocalPoint(asked);
    }

    const headers = {
      ...servingHeaders({
        key: request.key,
        contentType,
        version,
        requestedVersion: request.query.get('v'),
        revalidate,
        ...(variantTag ? { variant: variantTag } : {}),
      }),
      ...extra,
    };
    const validator = headers.ETag!;
    if ((request.ifNoneMatch ?? '').split(',').some((tag) => tag.trim().replace(/^W\//, '') === validator)) {
      return { status: 304, headers, body: null };
    }

    const range = rangeOf(request.range, body.byteLength);
    if (range === 'invalid') {
      return { status: 416, headers: { 'Content-Range': `bytes */${body.byteLength}` }, body: null };
    }
    if (range) {
      return {
        status: 206,
        headers: { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${body.byteLength}` },
        body: body.subarray(range.start, range.end + 1),
      };
    }
    return { status: 200, headers, body };
  }

  private async copy(
    request: DeliveryRequest,
    original: Buffer,
    version: string,
    tag: string,
    variant: ImageVariant & { readonly format: VariantFormat },
  ): Promise<Copy | null> {
    const focal = usesFocalPoint(variant)
      ? await this.focalPointOf(request.storeId, request.key).catch(() => null)
      : null;
    const id = [request.storeId, request.key, version, tag, focal ? `${focal.x}.${focal.y}` : ''].join('|');

    const ready = this.finished.get(id);
    if (ready) {
      // Re-inserted, so the map's order is the order of last use.
      this.finished.delete(id);
      this.finished.set(id, ready);
      return { body: ready, focal };
    }
    try {
      let making = this.pending.get(id);
      if (!making) {
        if (this.running >= MAX_RUNNING && this.waiting.length >= MAX_WAITING) return null;
        making = this.inTurn(() => this.engine!.resize(original, variant, focal)).finally(() =>
          this.pending.delete(id),
        );
        this.pending.set(id, making);
      }
      const body = await making;
      this.keep(id, body);
      return { body, focal };
    } catch {
      // A picture the engine cannot read is one a browser may still show.
      return null;
    }
  }

  private async inTurn<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= MAX_RUNNING) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.running += 1;
    try {
      return await work();
    } finally {
      // The place passes straight to the next in line, or is given up.
      const next = this.waiting.shift();
      if (next) next();
      else this.running -= 1;
    }
  }

  private keep(id: string, body: Buffer): void {
    if (this.finished.has(id) || body.byteLength > CACHE_BYTES / 4) return;
    this.finished.set(id, body);
    this.held += body.byteLength;
    for (const [oldest, bytes] of this.finished) {
      if (this.held <= CACHE_BYTES) break;
      this.finished.delete(oldest);
      this.held -= bytes.byteLength;
    }
  }
}

/** A centred crop to a fixed box: the merchant's point is the centre of it. */
const usesFocalPoint = (variant: ImageVariant): boolean =>
  variant.width !== null && variant.height !== null && variant.crop === 'center' && variant.padColor === null;

/** The smaller modern format when the browser takes it, else the original's. */
function negotiated(originalType: string, accept: string | undefined): VariantFormat {
  if (/image\/webp(?!\s*;\s*q=0(?:\.0*)?(?:,|$))/.test(accept ?? '')) return 'webp';
  // AVIF is only read here; a browser that takes it also takes WebP.
  return originalType === 'image/png' ? 'png' : originalType === 'image/webp' ? 'webp' : 'jpeg';
}
