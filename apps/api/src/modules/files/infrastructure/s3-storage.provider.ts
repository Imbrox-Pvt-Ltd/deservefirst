/**
 * Files · infrastructure/s3-storage.provider.ts
 * The object-store `StorageProvider`, for any S3-compatible service.
 *
 * Chosen by `STORAGE_PROVIDER=s3`. A named endpoint is addressed by path
 * (`https://host/bucket/key`), which every compatible service accepts; without
 * one the bucket is part of the host, which is what the original requires.
 *
 * Incomplete configuration fails when this is constructed — at boot — because
 * a missing key otherwise surfaces as a merchant's first upload failing.
 *
 * Refusals never carry the service's response body: it names the bucket and
 * the key id, and this message travels to a browser. Layer: infrastructure.
 */

import { createReadStream } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import type { StoreId } from '@deservefirst/contracts';

import type { ByteRange, LocalFile, StorageProvider, StoredObject } from '../../../core/adapters';
import { publicFileUrl, type StorageConfig } from '../config';
import { objectPathFor } from '../domain';
import { presignedUrl, sha256Hex, signedHeadersFor, type SigningKeys } from './sigv4';

/** Seven days, the longest a signed link may live. */
const MAX_EXPIRY_SECONDS = 604_800;
const TIMEOUT_MS = 30_000;

class ObjectStoreError extends Error {
  readonly status = 502;
  constructor(operation: string, status: number) {
    super(`The file store refused to ${operation} (${status}).`);
    this.name = 'ObjectStoreError';
  }
}

export class S3StorageProvider implements StorageProvider {
  private readonly keys: SigningKeys;
  private readonly region: string;
  private readonly base: string;

  constructor(
    private readonly config: StorageConfig,
    private readonly clock: () => Date = () => new Date(),
  ) {
    const missing = [
      ['STORAGE_BUCKET', config.bucket],
      ['STORAGE_REGION', config.region],
      ['STORAGE_ACCESS_KEY_ID', config.accessKeyId],
      ['STORAGE_SECRET_ACCESS_KEY', config.secretAccessKey],
    ].filter(([, value]) => !value);
    if (missing.length > 0) {
      throw new Error(`STORAGE_PROVIDER is "s3" but ${missing.map(([name]) => name).join(', ')} is not set.`);
    }
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.bucket!)) {
      throw new Error('STORAGE_BUCKET is not a valid bucket name.');
    }
    this.keys = {
      accessKeyId: config.accessKeyId!,
      secretAccessKey: config.secretAccessKey!,
      sessionToken: config.sessionToken ?? null,
    };
    this.region = config.region!;
    this.base = config.endpoint
      // slow-pattern: our own configuration, never a request.
      ? `${config.endpoint.replace(/\/+$/, '')}/${config.bucket}`
      : `https://${config.bucket}.s3.${config.region}.amazonaws.com`;
  }

  private urlFor(storeId: StoreId, path: string): URL {
    // Every character `objectPathFor` allows is already URL-safe, except in a
    // configured prefix, which is encoded here.
    const key = objectPathFor(this.config.prefix, String(storeId), path);
    return new URL(`${this.base}/${key.split('/').map(encodeURIComponent).join('/')}`);
  }

  private async send(
    method: 'GET' | 'HEAD' | 'PUT' | 'DELETE',
    storeId: StoreId,
    path: string,
    body?: Buffer,
    headers: Readonly<Record<string, string>> = {},
    signal: AbortSignal = AbortSignal.timeout(TIMEOUT_MS),
  ): Promise<Response> {
    const url = this.urlFor(storeId, path);
    const { host: _host, ...signed } = signedHeadersFor({
      method,
      url,
      headers,
      payloadHash: sha256Hex(body ?? ''),
      region: this.region,
      keys: this.keys,
      at: this.clock(),
    });
    return fetch(url, {
      method,
      headers: signed,
      ...(body ? { body: new Uint8Array(body) } : {}),
      // A redirect would carry a signature made for another address.
      redirect: 'error',
      signal,
    });
  }

  /**
   * One signed PUT from disk. Through `node:http` because the length must be
   * stated up front, which `fetch` will not do for a body it is given in pieces.
   * Timed by silence rather than in all: how long a gigabyte takes is not known.
   */
  async putFile(storeId: StoreId, path: string, file: LocalFile, contentType: string): Promise<void> {
    const url = this.urlFor(storeId, path);
    const { host: _host, ...headers } = signedHeadersFor({
      method: 'PUT',
      url,
      headers: { 'content-type': contentType },
      payloadHash: file.sha256,
      region: this.region,
      keys: this.keys,
      at: this.clock(),
    });
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(url, { method: 'PUT', headers: { ...headers, 'content-length': file.size } });
    request.setTimeout(TIMEOUT_MS, () => request.destroy(new ObjectStoreError('save that file', 504)));
    const answered = new Promise<number>((resolve, reject) => {
      request.on('response', (response) => {
        response.resume();
        resolve(response.statusCode ?? 502);
      });
      request.on('error', reject);
    });
    // A refusal can arrive, and close the connection, before the body is sent.
    const [status] = await Promise.all([
      answered,
      pipeline(createReadStream(file.path), request).catch(() => undefined),
    ]);
    if (status < 200 || status > 299) throw new ObjectStoreError('save that file', status);
  }

  async sizeOf(storeId: StoreId, path: string): Promise<number | null> {
    const response = await this.send('HEAD', storeId, path);
    if (response.ok) return Number(response.headers.get('content-length') ?? 0);
    if (response.status === 404) return null;
    throw new ObjectStoreError('read that file', response.status);
  }

  async read(storeId: StoreId, path: string, { start, end }: ByteRange): Promise<Readable | null> {
    // The clock stops at the first byte; a viewer may take an hour over the rest.
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), TIMEOUT_MS);
    try {
      const response = await this.send(
        'GET', storeId, path, undefined, { range: `bytes=${start}-${end}` }, giveUp.signal,
      );
      if (response.ok && response.body) return Readable.fromWeb(response.body as never);
      await response.body?.cancel();
      if (response.status === 404) return null;
      throw new ObjectStoreError('read that file', response.status);
    } finally {
      clearTimeout(timer);
    }
  }

  async put(storeId: StoreId, path: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const response = await this.send('PUT', storeId, path, body, { 'content-type': contentType });
    await response.body?.cancel();
    if (!response.ok) throw new ObjectStoreError('save that file', response.status);
    return { key: path, size: body.byteLength, contentType, url: publicFileUrl(this.config, storeId, path) };
  }

  async get(storeId: StoreId, path: string): Promise<Buffer | null> {
    const response = await this.send('GET', storeId, path);
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw new ObjectStoreError('read that file', response.status);
  }

  async delete(storeId: StoreId, path: string): Promise<void> {
    const response = await this.send('DELETE', storeId, path);
    await response.body?.cancel();
    // Already gone is what was asked for.
    if (!response.ok && response.status !== 404) {
      throw new ObjectStoreError('delete that file', response.status);
    }
  }

  async signedUrl(storeId: StoreId, path: string, expiresInSeconds: number): Promise<string> {
    return presignedUrl(
      { method: 'GET', url: this.urlFor(storeId, path), region: this.region, keys: this.keys, at: this.clock() },
      Math.min(Math.max(1, Math.floor(expiresInSeconds)), MAX_EXPIRY_SECONDS),
    );
  }
}
