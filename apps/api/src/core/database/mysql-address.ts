/**
 * Core · database/mysql-address.ts
 * How safely a MySQL address is reached, and what to say when it is not.
 *
 * On this machine nobody stands between the API and its database. Over a
 * network somebody might, so the address says how that is dealt with:
 *
 *   ?tls=/etc/blog/database-ca.pem    encrypted, checked against this authority
 *   ?tls=system                       the same, for a certificate everybody trusts
 *   ?allowPublicKeyRetrieval=true     neither, and accepted by the operator
 *
 * Layer: core/infrastructure.
 */

import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';

export interface MysqlSecurity {
  readonly allowPublicKeyRetrieval: boolean;
  readonly ssl?: {
    readonly ca?: string;
    readonly rejectUnauthorized: true;
    readonly verifyIdentity: true;
    readonly minVersion: 'TLSv1.2';
  };
}

/** Something about DATABASE_URL that only its operator can put right. */
export class DatabaseAddressError extends Error {
  override readonly name = 'DatabaseAddressError';
}

export function mysqlSecurity(url: URL): MysqlSecurity {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const tls = url.searchParams.get('tls');
  if (tls === null) {
    return {
      // MySQL 8 sends the key a password is locked with. MariaDB never does.
      allowPublicKeyRetrieval:
        ['127.0.0.1', '::1', 'localhost'].includes(host) || url.searchParams.get('allowPublicKeyRetrieval') === 'true',
    };
  }
  // The driver has no name to check a certificate against when it is given a number.
  if (isIP(host)) {
    throw new DatabaseAddressError(`DATABASE_URL: with tls, name the database's machine as its certificate does, not ${host}.`);
  }
  let ca: string | undefined;
  if (tls !== 'system') {
    try {
      ca = readFileSync(tls, 'utf8');
    } catch {
      throw new DatabaseAddressError(`DATABASE_URL: tls=${tls} is not a file this program may read. Give a certificate file, or tls=system.`);
    }
    if (!ca.includes('-----BEGIN CERTIFICATE-----')) throw new DatabaseAddressError(`DATABASE_URL: ${tls} holds no certificate.`);
  }
  return {
    allowPublicKeyRetrieval: false,
    ssl: { ...(ca === undefined ? {} : { ca }), rejectUnauthorized: true, verifyIdentity: true, minVersion: 'TLSv1.2' },
  };
}

const CERTIFICATE = /^(ERR_TLS_|CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|ERR_SSL_|HANDSHAKE_SSL_ERROR$)/;

/** What the driver could not do, in words that name the choice. Any other error as it came. */
export function explained(error: unknown, url: URL): unknown {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: string };
  if (code === 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED') {
    return new DatabaseAddressError(
      `The connection to the database on ${url.hostname} is not encrypted, so its password was not sent. ` +
        'Best: encrypt it, with ?tls=<certificate file> at the end of DATABASE_URL. Only on a private network you trust: ' +
        '?allowPublicKeyRetrieval=true, which lets anybody between the two machines pretend to be the database and learn the password.',
    );
  }
  if (code === 'HANDSHAKE_NO_SSL_SUPPORT') {
    return new DatabaseAddressError(`DATABASE_URL asks for tls, and the database on ${url.hostname} does not offer it. Turn it on there.`);
  }
  if (url.searchParams.has('tls') && typeof code === 'string' && CERTIFICATE.test(code)) {
    return new DatabaseAddressError(
      `The certificate of the database on ${url.hostname} was refused, so its password was not sent: ${message}. ` +
        'The name in DATABASE_URL has to be in the certificate, and tls has to name the authority that signed it.',
    );
  }
  return error;
}
