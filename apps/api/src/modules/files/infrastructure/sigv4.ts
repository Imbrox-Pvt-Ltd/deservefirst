/**
 * Files · infrastructure/sigv4.ts
 * Request signing for S3-compatible object stores (Signature Version 4).
 *
 * Written out with `node:crypto` rather than taken from an SDK: four small
 * hashes are the whole of what this platform needs, and the published test
 * vectors say whether they are right. Pure — the clock is an argument — so a
 * vector can be replayed. It signs the address it is given: the provider has
 * already put the `storeId` in it. Layer: infrastructure.
 */

import { createHash, createHmac } from 'node:crypto';

export interface SigningKeys {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** Present only for temporary credentials. */
  readonly sessionToken?: string | null;
}

export interface SignableRequest {
  readonly method: string;
  readonly url: URL;
  readonly headers: Readonly<Record<string, string>>;
  readonly payloadHash: string;
  readonly region: string;
  readonly keys: SigningKeys;
  readonly at: Date;
}

export const sha256Hex = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
const hmac = (key: string | Buffer, value: string): Buffer => createHmac('sha256', key).update(value).digest();

/** RFC 3986, which is stricter than `encodeURIComponent` by five characters. */
export const encodeRfc3986 = (value: string): string =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const timestamp = (at: Date): string => at.toISOString().replace(/[-:]|\.\d{3}/g, '');

const canonicalQuery = (url: URL): string =>
  [...url.searchParams]
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .sort()
    .join('&');

function signature(request: SignableRequest, headers: Readonly<Record<string, string>>, payloadHash: string) {
  const stamp = timestamp(request.at);
  const day = stamp.slice(0, 8);
  const scope = `${day}/${request.region}/s3/aws4_request`;
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(';');
  const canonical = [
    request.method,
    // The path is already encoded, once; S3 signs it as sent.
    request.url.pathname,
    canonicalQuery(request.url),
    ...names.map((name) => `${name}:${headers[name]!.trim().replace(/\s+/g, ' ')}`),
    '',
    signedHeaders,
    payloadHash,
  ].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256Hex(canonical)].join('\n');
  const key = ['s3', 'aws4_request'].reduce<Buffer>(
    (held, part) => hmac(held, part),
    hmac(hmac(`AWS4${request.keys.secretAccessKey}`, day), request.region),
  );
  return { scope, signedHeaders, value: hmac(key, toSign).toString('hex') };
}

/** The headers to send, `authorization` included. */
export function signedHeadersFor(request: SignableRequest): Record<string, string> {
  const headers: Record<string, string> = {
    ...Object.fromEntries(Object.entries(request.headers).map(([k, v]) => [k.toLowerCase(), v])),
    host: request.url.host,
    'x-amz-content-sha256': request.payloadHash,
    'x-amz-date': timestamp(request.at),
    ...(request.keys.sessionToken ? { 'x-amz-security-token': request.keys.sessionToken } : {}),
  };
  const signed = signature(request, headers, request.payloadHash);
  return {
    ...headers,
    authorization:
      `AWS4-HMAC-SHA256 Credential=${request.keys.accessKeyId}/${signed.scope},` +
      `SignedHeaders=${signed.signedHeaders},Signature=${signed.value}`,
  };
}

/** A link anybody may follow until it expires. */
export function presignedUrl(
  request: Omit<SignableRequest, 'headers' | 'payloadHash'>,
  expiresInSeconds: number,
): string {
  const url = new URL(request.url);
  const stamp = timestamp(request.at);
  url.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
  url.searchParams.set(
    'X-Amz-Credential',
    `${request.keys.accessKeyId}/${stamp.slice(0, 8)}/${request.region}/s3/aws4_request`,
  );
  url.searchParams.set('X-Amz-Date', stamp);
  url.searchParams.set('X-Amz-Expires', String(expiresInSeconds));
  if (request.keys.sessionToken) url.searchParams.set('X-Amz-Security-Token', request.keys.sessionToken);
  url.searchParams.set('X-Amz-SignedHeaders', 'host');

  const unsigned = 'UNSIGNED-PAYLOAD';
  const { value } = signature(
    { ...request, url, headers: {}, payloadHash: unsigned },
    { host: url.host },
    unsigned,
  );
  return `${url.origin}${url.pathname}?${canonicalQuery(url)}&X-Amz-Signature=${value}`;
}
