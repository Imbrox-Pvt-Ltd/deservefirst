/**
 * Files · application/file-delivery.ts
 * Answering a public request for a file's bytes, sized if it asks to be.
 *
 * Anonymous and hot, so a picture is served without the database: the key says
 * the type and the bytes say the version. A row is read for a crop's focal
 * point, for a video, and for an address nothing is stored under.
 *
 * That last one keeps old links alive. The id in an address is the file; the
 * name after it is decoration, and a file kept under another name is served
 * from there.
 *
 * Video is passed through a piece at a time and never held.
 *
 * Making copies is bounded in three ways, because anybody may ask: two at a
 * time, a short queue behind them, and a fixed amount of memory for finished
 * ones. Past the queue the original is served — larger than asked for, and
 * still the right picture. Layer: application.
 */

import type { Readable } from 'node:stream';

import type { StoreId } from '@deservefirst/contracts';

import type { StorageProvider } from '../../../core/adapters';
import {
  assertObjectPath,
  contentTypeOf,
  isResizable,
  isVideo,
  rangeOf,
  servingHeaders,
  variantFrom,
  versionOf,
  type FocalPoint,
  type ImageVariant,
  type StoredFile,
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
  readonly body: Buffer | Readable | null;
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
    /** The file an address names, by the id in it. */
    private readonly fileAt: (storeId: string, key: string) => Promise<StoredFile | null>,
    private readonly gate: ServingGate,
  ) {}

  /** Whether this install can make sized copies at all. */
  get resizes(): boolean {
    return this.engine !== null;
  }

  async deliver(request: DeliveryRequest): Promise<Delivery> {
    assertObjectPath(request.storeId, request.key);
    const state = await this.gate(request.storeId, request.key);
    if (state !== 'open') {
      // Never stored: a shared cache would go on refusing after it reopens.
      return {
        status: state === 'suspended' ? 503 : 404,
        headers: { 'Cache-Control': 'no-store', ...(state === 'suspended' ? { 'Retry-After': '3600' } : {}) },
        body: null,
      };
    }

    if (isVideo(contentTypeOf(request.key))) return this.video(request);

    let key = request.key;
    let original = await this.storage.get(request.storeId as StoreId, key);
    if (!original) {
      const file = await this.fileAt(request.storeId, key);
      // Never read whole, whatever extension the address was given.
      if (file && isVideo(file.mimeType)) return this.video(request);
      if (file && file.storageKey !== key) {
        key = file.storageKey;
        original = await this.storage.get(request.storeId as StoreId, key);
      }
    }
    if (!original) return NOT_HERE;

    const version = versionOf(original);
    const originalType = contentTypeOf(key);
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
        key,
        contentType,
        version,
        requestedVersion: request.query.get('v'),
        revalidate,
        ...(variantTag ? { variant: variantTag } : {}),
      }),
      ...extra,
    };
    if (alreadyHeld(request, headers)) return { status: 304, headers, body: null };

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

  /** The row says the version, because hashing a video for every request would be reading it. */
  private async video(request: DeliveryRequest): Promise<Delivery> {
    const storeId = request.storeId as StoreId;
    const file = await this.fileAt(storeId, request.key);
    const size = file ? await this.storage.sizeOf(storeId, file.storageKey) : null;
    if (!file || size === null) return NOT_HERE;

    const headers = servingHeaders({
      key: file.storageKey,
      contentType: contentTypeOf(file.storageKey),
      version: file.contentVersion ?? `size-${size}`,
      requestedVersion: request.query.get('v'),
      // Mid-replacement the row and the bytes can disagree for a moment, and an
      // answer from that moment must not be kept for a year.
      revalidate: size !== file.sizeBytes,
    });
    if (alreadyHeld(request, headers)) return { status: 304, headers, body: null };

    const range = rangeOf(request.range, size);
    if (range === 'invalid') {
      return { status: 416, headers: { 'Content-Range': `bytes */${size}` }, body: null };
    }
    const { start, end } = range ?? { start: 0, end: size - 1 };
    const body = await this.storage.read(storeId, file.storageKey, { start, end });
    if (!body) return NOT_HERE;
    return {
      status: range ? 206 : 200,
      headers: {
        ...headers,
        'Content-Length': String(end - start + 1),
        ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
      },
      body,
    };
  }

  private async copy(
    request: DeliveryRequest,
    original: Buffer,
    version: string,
    tag: string,
    variant: ImageVariant & { readonly format: VariantFormat },
  ): Promise<Copy | null> {
    const focal = usesFocalPoint(variant)
      ? ((await this.fileAt(request.storeId, request.key).catch(() => null))?.focalPoint ?? null)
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

/** Briefly, so a deleted file that returns under a CDN is not gone for a year. */
const NOT_HERE: Delivery = { status: 404, headers: { 'Cache-Control': 'public, max-age=30' }, body: null };

const alreadyHeld = (request: DeliveryRequest, headers: Readonly<Record<string, string>>): boolean =>
  (request.ifNoneMatch ?? '').split(',').some((tag) => tag.trim().replace(/^W\//, '') === headers.ETag);

/** A centred crop to a fixed box: the merchant's point is the centre of it. */
const usesFocalPoint = (variant: ImageVariant): boolean =>
  variant.width !== null && variant.height !== null && variant.crop === 'center' && variant.padColor === null;

/** The smaller modern format when the browser takes it, else the original's. */
function negotiated(originalType: string, accept: string | undefined): VariantFormat {
  if (/image\/webp(?!\s*;\s*q=0(?:\.0*)?(?:,|$))/.test(accept ?? '')) return 'webp';
  // AVIF is only read here; a browser that takes it also takes WebP.
  return originalType === 'image/png' ? 'png' : originalType === 'image/webp' ? 'webp' : 'jpeg';
}
