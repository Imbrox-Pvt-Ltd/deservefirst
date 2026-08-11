/**
 * Core · net/fetch-remote-file.ts
 * Downloading a file from a URL somebody else chose (**B47-002**).
 *
 * The catalogue import needs this and it is the only reason it exists: a
 * merchant's export carries `Image Src` pointing at their old store, and the
 * only way to bring the photograph across is for this server to go and get it.
 * A server that fetches a caller-supplied URL is a request-forgery surface —
 * the caller picks the destination and the request leaves from inside the
 * network, carrying whatever that network trusts.
 *
 * Seven things have to be true, and Batch 47 dated this rather than shipping
 * five of them, because a fetch with five is a hole with a feature attached:
 *
 * 1. **http/https only** — `file:`, `gopher:` and friends reach the disk and
 *    the local network, and a scheme check is the cheapest of the seven.
 * 2. **The ADDRESS is checked, not the hostname.** A name is not a
 *    destination; `internal.example.com` can resolve to `10.0.0.5` and
 *    `localhost.attacker.com` resolves to `127.0.0.1` on purpose.
 * 3. **Checked at connect time, in the socket's own lookup.** Resolving first
 *    and connecting after leaves a window where the second resolution returns
 *    a different address — DNS rebinding, and it is not theoretical; it is a
 *    documented technique with public tooling. The check runs INSIDE the
 *    lookup the connection itself uses, so there is no second resolution to
 *    disagree with.
 * 4. **Every redirect hop is checked the same way.** A public URL that 302s to
 *    `169.254.169.254` is the whole attack in one response header, so
 *    redirects are followed by hand rather than by the client.
 * 5. **The byte cap is enforced while streaming.** `Content-Length` is a claim
 *    by the server being fetched; trusting it means a lying server can send
 *    ten gigabytes into memory.
 * 6. **The content type is on an allowlist**, checked against what came back
 *    rather than what the URL looked like.
 * 7. **A timeout**, so a server that accepts the connection and then says
 *    nothing cannot hold a request open.
 * Layer: core.
 */

import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';
import { request as httpRequest, type ClientRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';

import { blockedAddressMessage, blockedAddressReason } from './private-address';

export interface RemoteFile {
  readonly body: Buffer;
  readonly mimeType: string;
  /** The last URL in the redirect chain — what the bytes actually came from. */
  readonly url: string;
}

export interface FetchRemoteOptions {
  readonly maxBytes: number;
  readonly allowedMimeTypes: readonly string[];
  readonly timeoutMs?: number;
  readonly maxRedirects?: number;
}

/**
 * A refusal a caller can report per row.
 *
 * Its own error with a `reason` because the import puts this in front of a
 * merchant: "that address is this server itself" is actionable and "fetch
 * failed" is not.
 */
export class RemoteFetchRefused extends Error {
  constructor(
    readonly reason:
      | 'scheme'
      | 'blocked-address'
      | 'too-many-redirects'
      | 'status'
      | 'content-type'
      | 'too-large'
      | 'timeout'
      | 'unreachable',
    message: string,
  ) {
    super(message);
    this.name = 'RemoteFetchRefused';
  }
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_REDIRECTS = 3;

/**
 * A DNS lookup that refuses an address this platform will not connect to.
 *
 * **This is the load-bearing part.** Node lets a request supply its own
 * `lookup`, and the socket uses the address this returns — so a check here is
 * a check on the address the connection will actually use. Resolving
 * separately and then connecting by hostname would leave the rebinding window
 * open, which is the difference between a check and the appearance of one.
 */
function guardedLookup(
  hostname: string,
  options: { all?: boolean; family?: number },
  callback: (
    error: NodeJS.ErrnoException | null,
    address?: string | { address: string; family: number }[],
    family?: number,
  ) => void,
): void {
  /**
   * Always resolved with `all`, whatever the caller asked for.
   *
   * Refusing when ANY answer is blocked is the right severity: a name that
   * answers with a public address and a private one is a name being used to
   * reach the private one, and taking only the first would let the order of a
   * DNS response decide whether the check runs.
   */
  dnsLookup(hostname, { all: true, ...(options.family ? { family: options.family } : {}) }, (error, addresses) => {
    if (error) return callback(error);

    for (const entry of addresses) {
      const reason = blockedAddressReason(entry.address, entry.family === 6 ? 6 : 4);
      if (reason) {
        const refusal: NodeJS.ErrnoException = new Error(
          `${hostname} resolves to ${entry.address} — ${blockedAddressMessage(reason)}`,
        );
        refusal.code = 'DF_BLOCKED_ADDRESS';
        return callback(refusal);
      }
    }

    const first = addresses[0];
    if (!first) {
      const empty: NodeJS.ErrnoException = new Error(`${hostname} did not resolve`);
      empty.code = 'ENOTFOUND';
      return callback(empty);
    }

    // Answer in the shape the caller asked for: the agent passes `all` through
    // from its own options and expects the matching callback arity.
    return options.all ? callback(null, addresses) : callback(null, first.address, first.family);
  });
}

/** One hop. Returns either the response or where it points next. */
function hop(
  url: URL,
  timeoutMs: number,
): Promise<{ kind: 'response'; response: IncomingMessage } | { kind: 'redirect'; to: string }> {
  return new Promise((resolve, reject) => {
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;

    const request: ClientRequest = send(
      url,
      {
        method: 'GET',
        lookup: guardedLookup as never,
        timeout: timeoutMs,
        headers: {
          // Named honestly. A server refusing this is a server that has decided
          // not to serve importers, which is its right.
          'user-agent': 'DeserveFirst-Import/1.0',
          accept: 'image/*',
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;

        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          resolve({ kind: 'redirect', to: response.headers.location });
          return;
        }

        if (status < 200 || status >= 300) {
          response.resume();
          reject(new RemoteFetchRefused('status', `that address answered ${status}`));
          return;
        }

        resolve({ kind: 'response', response });
      },
    );

    request.on('timeout', () => {
      request.destroy();
      reject(new RemoteFetchRefused('timeout', `that address did not answer within ${timeoutMs / 1000}s`));
    });

    request.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'DF_BLOCKED_ADDRESS') {
        reject(new RemoteFetchRefused('blocked-address', error.message));
        return;
      }
      reject(new RemoteFetchRefused('unreachable', `that address could not be reached: ${error.message}`));
    });

    request.end();
  });
}

/**
 * Reads the body, stopping the moment it exceeds the cap.
 *
 * Exported because it is one of the seven checks and the only way to test it
 * against a real stream: every address this test suite can bind is one the
 * guard refuses — which is the guard working — so the response half is proved
 * here and end to end through the import.
 */
export function readCapped(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    response.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        /**
         * Destroyed mid-stream rather than after the fact.
         *
         * `Content-Length` is checked first as a courtesy — it saves opening
         * the tap on a file that announces itself as too big — but it is a
         * claim by the server being fetched, and a server that lies about it
         * would otherwise stream as much as it liked into this process.
         */
        response.destroy();
        reject(
          new RemoteFetchRefused(
            'too-large',
            `that file is larger than ${Math.round(maxBytes / (1024 * 1024))} MB`,
          ),
        );
        return;
      }
      chunks.push(chunk);
    });

    response.on('error', (error: Error) => {
      reject(new RemoteFetchRefused('unreachable', `the download stopped: ${error.message}`));
    });
    response.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

/**
 * Fetches a file, or refuses with a reason a merchant can act on.
 *
 * Redirects are followed here rather than by the client so every hop goes
 * through the same guarded connection — a public URL that redirects into
 * private space is the whole attack, and a client following redirects for us
 * would make hops two and three invisible.
 */
export async function fetchRemoteFile(
  rawUrl: string,
  options: FetchRemoteOptions,
): Promise<RemoteFile> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;

  let url = parseHttpUrl(rawUrl);

  for (let redirects = 0; ; redirects += 1) {
    if (redirects > maxRedirects) {
      throw new RemoteFetchRefused(
        'too-many-redirects',
        `that address redirected more than ${maxRedirects} times`,
      );
    }

    const result = await hop(url, timeoutMs);

    if (result.kind === 'redirect') {
      // Relative locations are legal and common; resolved against the hop that
      // sent them, then re-checked from scratch by the next iteration.
      url = parseHttpUrl(new URL(result.to, url).toString());
      continue;
    }

    const { response } = result;
    const mimeType = mimeTypeOf(response.headers['content-type']);

    if (!options.allowedMimeTypes.includes(mimeType)) {
      response.destroy();
      throw new RemoteFetchRefused(
        'content-type',
        `that address returned ${mimeType || 'no content type'}, which is not an image this store accepts`,
      );
    }

    const announced = Number(response.headers['content-length'] ?? 0);
    if (announced > options.maxBytes) {
      response.destroy();
      throw new RemoteFetchRefused(
        'too-large',
        `that file is larger than ${Math.round(options.maxBytes / (1024 * 1024))} MB`,
      );
    }

    return { body: await readCapped(response, options.maxBytes), mimeType, url: url.toString() };
  }
}

/**
 * A URL this platform is willing to open, or a refusal.
 *
 * Scheme first because it is the cheapest check and the widest: `file:` reads
 * the disk this process can see, and there is no version of an image import
 * that needs it.
 */
function parseHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new RemoteFetchRefused('scheme', `"${raw}" is not a web address`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new RemoteFetchRefused('scheme', `${url.protocol} addresses cannot be fetched — use http or https`);
  }

  /**
   * A URL whose host is already an ADDRESS never reaches the guarded lookup.
   *
   * Node resolves a hostname through `lookup` and connects straight to a
   * literal, so `http://169.254.169.254/` — the metadata service, the most
   * valuable target there is — would have gone out unchecked. The lookup guard
   * is still the load-bearing one for names, because a name can change between
   * a check and a connection; a literal cannot, so checking it here is both
   * sound and complete.
   *
   * **This was a real hole, and it was open until the tests connected to a real
   * socket.** A mocked `http.request` would have proved the lookup path and
   * said nothing about the case that skips it.
   */
  const literal = url.hostname.replace(/^\[|\]$/g, '');
  const family = isIP(literal);
  if (family !== 0) {
    const reason = blockedAddressReason(literal, family === 6 ? 6 : 4);
    if (reason) {
      throw new RemoteFetchRefused(
        'blocked-address',
        `${literal} — ${blockedAddressMessage(reason)}`,
      );
    }
  }

  return url;
}

/**
 * The bare content type, without its parameters.
 *
 * `image/png; charset=binary` is a PNG. Comparing the whole header against an
 * allowlist would refuse most real servers, and lowercasing matters because
 * `IMAGE/PNG` is the same type — a case-sensitive allowlist is a check that
 * looks right and refuses valid files.
 */
export function mimeTypeOf(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  return (value ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}
