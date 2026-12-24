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
 * Nothing leaves here that says where a picture was taken or with whose camera.
 * Uploads are cleaned before they are stored. A file from before that was so is
 * cleaned here, on its way out, until the job has replaced the stored one.
 *
 * When storage fails, or the server cannot clean a file now, the answer is "try
 * again", never the file as it is: only one that cannot be read goes out so.
 *
 * Making copies is bounded in three ways, because anybody may ask: two at a
 * time, a short queue behind them, and a fixed amount of memory for finished
 * ones. Past the queue the original is served — larger than asked for, and
 * still the right picture. Layer: application.
 */

import { Readable } from 'node:stream';

import type { StoreId } from '@deservefirst/contracts';

import type { StorageProvider } from '../../../core/adapters';
import { WORTH_A_TURN, inTurn } from '../../../core/http/in-turn';
import { isMovie, overwritten, privatePartsOfVideo, withoutPrivateParts, type Patch } from '../../../core/media';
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
/** Pictures not known to be clean that are held at once. Others wait with nothing in hand. */
const MAX_UNKNOWN = 4;
/** How many answers to "is it clean" are remembered. */
const REMEMBERED = 20_000;
const REMEMBERED_FILMS = 200;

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
  /** The version of each picture that was found to have nothing to take out. */
  private readonly clean = new Map<string, string>();
  private unknown = 0;
  private readonly inLine: (() => void)[] = [];
  private readonly films = new Map<string, readonly Patch[]>();

  constructor(
    private readonly storage: StorageProvider,
    private readonly engine: ImageEngine | null,
    /** The file an address names, by the id in it. */
    private readonly fileAt: (storeId: string, key: string) => Promise<StoredFile | null>,
    private readonly gate: ServingGate,
    /** Told of a stored file that is still to be cleaned, so that it is, once. */
    private readonly notClean: (storeId: string, key: string) => void = () => undefined,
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

    try {
      return await this.answer(request);
    } catch (error) {
      // Nobody could say whether it is clean, so it is not sent. Not a word about
      // the file either: the same address works again as soon as the server does.
      console.error(`[files] ${request.key} of store ${request.storeId} could not be sent now`, error);
      this.notClean(request.storeId, request.key);
      return NOT_NOW;
    }
  }

  private async answer(request: DeliveryRequest): Promise<Delivery> {
    if (isVideo(contentTypeOf(request.key))) return this.video(request);

    let key = request.key;
    let found = await this.picture(request.storeId, key);
    if (!found) {
      const file = await this.fileAt(request.storeId, key);
      // Never read whole, whatever extension the address was given.
      if (file && isVideo(file.mimeType)) return this.video(request);
      if (file && file.storageKey !== key) {
        key = file.storageKey;
        found = await this.picture(request.storeId, key);
      }
    }
    if (!found) return NOT_HERE;
    const { body: original, version } = found;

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
        download: request.query.has('download'),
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

  /**
   * A stored file without what must not be told, or null when there is none.
   * What cannot be read is sent as it is: its page in the admin says so.
   */
  private async picture(storeId: string, key: string): Promise<{ readonly body: Buffer; readonly version: string } | null> {
    const id = `${storeId}|${key}`;
    if (this.clean.has(id)) return this.cleaned(id, storeId, key);
    if (this.unknown >= MAX_UNKNOWN) await new Promise<void>((resolve) => this.inLine.push(resolve));
    else this.unknown += 1;
    try {
      return await this.cleaned(id, storeId, key);
    } finally {
      const next = this.inLine.shift();
      if (next) next();
      else this.unknown -= 1;
    }
  }

  private async cleaned(id: string, storeId: string, key: string) {
    const stored = await this.storage.get(storeId as StoreId, key);
    if (!stored) return null;
    const version = versionOf(stored);
    if (this.clean.get(id) === version) return { body: stored, version };

    const work = () => withoutPrivateParts(contentTypeOf(key), stored, { reuse: true });
    // Half a picture may look like one that cannot be read, and that is not its fault.
    if ((await this.storage.sizeOf(storeId as StoreId, key)) !== stored.byteLength) {
      throw new Error('Storage gave only part of a picture.');
    }
    const { body } = stored.byteLength > WORTH_A_TURN ? await inTurn(work) : work();
    if (body === stored) {
      if (this.clean.size >= REMEMBERED) this.clean.clear();
      this.clean.set(id, version);
      return { body, version };
    }
    this.clean.delete(id);
    this.notClean(storeId, key);
    return { body, version: versionOf(body) };
  }

  /** The row says the version, because hashing a video for every request would be reading it. */
  private async video(request: DeliveryRequest): Promise<Delivery> {
    const storeId = request.storeId as StoreId;
    const file = await this.fileAt(storeId, request.key);
    const size = file ? await this.storage.sizeOf(storeId, file.storageKey) : null;
    if (!file || size === null) return NOT_HERE;

    const patches = file.clean || !isMovie(file.mimeType) ? [] : await this.patchesOf(storeId, file, size);
    if (patches.length > 0) this.notClean(request.storeId, request.key);

    const headers = servingHeaders({
      key: file.storageKey,
      contentType: contentTypeOf(file.storageKey),
      version: file.contentVersion ?? `size-${size}`,
      requestedVersion: request.query.get('v'),
      download: request.query.has('download'),
      // Mid-replacement the row and the bytes can disagree for a moment, and an
      // answer from that moment must not be kept for a year.
      revalidate: size !== file.sizeBytes || patches.length > 0,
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
      body: patches.length > 0 ? Readable.from(overwritten(body, start, patches), { objectMode: false }) : body,
    };
  }

  /** What to write over in a film stored before films were cleaned. */
  private async patchesOf(storeId: StoreId, file: StoredFile, size: number): Promise<readonly Patch[]> {
    const id = `${storeId}|${file.id}|${file.version}|${size}`;
    const known = this.films.get(id);
    if (known) return known;
    const { patches } = await privatePartsOfVideo(async (from, length) => {
      const part = from < size ? await this.storage.read(storeId, file.storageKey, { start: from, end: Math.min(from + length, size) - 1 }) : null;
      const pieces: Buffer[] = [];
      for await (const piece of part ?? []) pieces.push(piece as Buffer);
      return Buffer.concat(pieces);
    }, size);
    const oldest = this.films.keys().next();
    if (this.films.size >= REMEMBERED_FILMS && !oldest.done) this.films.delete(oldest.value);
    this.films.set(id, patches);
    return patches;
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

/** Never kept anywhere: the next request may be the one that works. */
const NOT_NOW: Delivery = { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' }, body: null };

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
