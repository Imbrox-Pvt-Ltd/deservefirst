/**
 * Storefront · api/compression.ts
 * Text made smaller on its way out, without telling anybody anything.
 *
 * Only what every visitor would be sent alike. A compressed length gives away
 * whether something a stranger put into a page also appears elsewhere in it,
 * so a page that knows its visitor, by a cart or a session, is sent as it is,
 * and so is anything marked private. The admin API is not compressed at all.
 *
 * A kept page is squeezed once, when it is kept. It cannot be kept whole,
 * because its nonce differs in every answer; so the text either side of each
 * nonce is kept squeezed and the nonce goes in between as it is, which the
 * format allows. A warm page then costs a checksum.
 *
 * Everything else is remembered by its content: a theme's stylesheet is
 * squeezed once, however many visitors ask.
 * Layer: api.
 */

import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliCompress, constants, crc32, deflateRaw, gzip } from 'node:zlib';

import type { StorefrontResponse } from './storefront.handler';

const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);
const deflateAsync = promisify(deflateRaw);

/** Text. Pictures, fonts and archives are compressed already. */
const TEXT =
  /^(?:text\/|application\/(?:[\w.-]+\+)?(?:json|xml|javascript|manifest)\b|image\/svg\+xml)/i;
/** Below this, the headers cost more than is saved. */
const WORTH_IT = 1024;

export type Encoding = 'br' | 'gzip';

/** What a client accepts, in our order where it has none. */
export function acceptedEncodings(header: string | null | undefined): readonly Encoding[] {
  const weights = new Map<string, number>();
  for (const entry of String(header ?? '').toLowerCase().split(',')) {
    const [name = '', ...parameters] = entry.split(';').map((part) => part.trim());
    const q = parameters.find((parameter) => parameter.startsWith('q='));
    if (name !== '') weights.set(name, q === undefined ? 1 : Number(q.slice(2)) || 0);
  }
  const weightOf = (name: Encoding) => weights.get(name) ?? weights.get('*') ?? 0;
  return (['br', 'gzip'] as const)
    .filter((name) => weightOf(name) > 0)
    .sort((a, b) => weightOf(b) - weightOf(a));
}

// --------------------------------------------------------------- kept pages

/** Fills a nonce's place while squeezing. No page has one, so none matches it. */
const NOTHING = '\0';

/** A page in pieces, split where its nonce goes. */
export interface SqueezedPage {
  readonly parts: readonly Buffer[];
  readonly nonceLength: number;
}

/** Away from the main thread: a theme may make a page of eight megabytes. */
export async function squeezePage(
  body: string,
  placeholder: string | null,
  nonceLength: number,
): Promise<SqueezedPage | null> {
  if (body.length < WORTH_IT || body.includes(NOTHING)) return null;
  const texts = placeholder === null ? [body] : body.split(placeholder);
  const gap = Buffer.alloc(nonceLength);
  let before = Buffer.alloc(0);
  const parts: Buffer[] = [];
  for (const text of texts) {
    const bytes = Buffer.from(text);
    const part = await deflateAsync(bytes, {
      // Ends on a whole byte and leaves the stream open for what follows.
      finishFlush: constants.Z_SYNC_FLUSH,
      ...(before.length > 0 ? { dictionary: before } : {}),
    });
    // What came just before, at its true distance, as the reader will have it.
    before = Buffer.concat([before, bytes, gap]).subarray(-32_768);
    parts.push(part);
  }
  return { parts, nonceLength };
}

const GZIP_HEADER = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);
const LAST_BLOCK = Buffer.from([1, 0, 0, 0xff, 0xff]);

/** The pieces with this answer's nonce between them, or null if it will not fit. */
export function joinPage(page: SqueezedPage, nonce: string | null, body: string): Buffer | null {
  const plain = Buffer.from(nonce ?? '');
  if (page.parts.length > 1 && plain.length !== page.nonceLength) return null;
  // A block stored as it is: its length, the length inverted, the bytes.
  const block = Buffer.alloc(5 + plain.length);
  block.writeUInt16LE(plain.length, 1);
  block.writeUInt16LE(~plain.length & 0xffff, 3);
  plain.copy(block, 5);

  const trailer = Buffer.alloc(8);
  trailer.writeUInt32LE(crc32(body), 0);
  trailer.writeUInt32LE(Buffer.byteLength(body) >>> 0, 4);
  return Buffer.concat([
    GZIP_HEADER,
    ...page.parts.flatMap((part, index) => (index === 0 ? [part] : [block, part])),
    LAST_BLOCK,
    trailer,
  ]);
}

// ------------------------------------------------------------ on the way out

export interface OutgoingRequest {
  readonly acceptEncoding?: string | null;
  /** The visitor brought something of their own: a cart or a session. */
  readonly personal: boolean;
}

export interface OutgoingResponse {
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | Buffer;
}

export class ResponseEncoder {
  /** Oldest first, so the first key is the one to drop. */
  private readonly kept = new Map<string, Buffer>();
  private bytes = 0;

  constructor(private readonly maxBytes = 16 * 1024 * 1024) {}

  async encode(response: StorefrontResponse, request: OutgoingRequest): Promise<OutgoingResponse> {
    const { body } = response;
    const type = response.headers['content-type'] ?? '';
    if (!TEXT.test(type) || response.headers['content-encoding']) return response;

    const headers: Record<string, string> = {
      ...response.headers,
      // On every answer of this kind, or a shared cache hands one form to all.
      vary: withAcceptEncoding(response.headers.vary),
      // The same document in several forms, which a strong tag may not name.
      ...(response.headers.etag
        ? { etag: response.headers.etag.replace(/^(?!W\/)/, 'W/') }
        : {}),
    };
    // A kept page is everybody's, whatever it tells caches that cannot see a cart.
    const shared =
      Boolean(response.squeezed) ||
      !/\b(?:no-store|private)\b/i.test(response.headers['cache-control'] ?? '');
    if (request.personal || !shared || Buffer.byteLength(body) < WORTH_IT) return { headers, body };

    const accepted = acceptedEncodings(request.acceptEncoding);
    const [best] = accepted;
    if (!best) return { headers, body };

    if (accepted.includes('gzip') && response.squeezed && typeof body === 'string') {
      const joined = joinPage(response.squeezed, response.nonce ?? null, body);
      if (joined) return { headers: { ...headers, 'content-encoding': 'gzip' }, body: joined };
    }
    // Never the same twice, so there is nothing to remember.
    if (response.nonce && accepted.includes('gzip')) {
      return {
        headers: { ...headers, 'content-encoding': 'gzip' },
        body: await gzipAsync(body, { level: 4 }),
      };
    }
    return { headers: { ...headers, 'content-encoding': best }, body: await this.remembered(body, best) };
  }

  private async remembered(body: string | Buffer, encoding: Encoding): Promise<Buffer> {
    const key = `${encoding}:${createHash('sha256').update(body).digest('base64')}`;
    const found = this.kept.get(key);
    if (found) {
      this.kept.delete(key);
      this.kept.set(key, found);
      return found;
    }
    const made =
      encoding === 'br'
        ? await brotliAsync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } })
        : await gzipAsync(body);
    if (!this.kept.has(key)) this.bytes += made.length;
    this.kept.set(key, made);
    while (this.bytes > this.maxBytes && this.kept.size > 1) {
      const [oldest, dropped] = this.kept.entries().next().value as [string, Buffer];
      this.kept.delete(oldest);
      this.bytes -= dropped.length;
    }
    return made;
  }
}

function withAcceptEncoding(vary: string | undefined): string {
  if (!vary) return 'Accept-Encoding';
  return /(?:^|,)\s*(?:accept-encoding|\*)\s*(?:,|$)/i.test(vary) ? vary : `${vary}, Accept-Encoding`;
}
