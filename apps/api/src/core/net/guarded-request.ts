/**
 * Core · net/guarded-request.ts
 * One HTTP request to an address somebody else chose.
 *
 * The only way this platform connects to a URL that a merchant, a partner or a
 * redirect supplied. Image imports and webhook deliveries both use it, because
 * two copies of this check is how one of them ends up without it.
 *
 * The address is checked INSIDE the socket's own lookup, so the address that
 * was checked is the address that is connected to. Resolving first and
 * connecting by name afterwards leaves a second lookup that can answer
 * differently, and tooling to make it do so is public. The name still travels
 * as the Host header and the TLS server name, so certificates are verified as
 * they always were.
 *
 * Redirects are never followed here: each hop is a new destination, and a
 * caller that wants to follow one calls this again.
 * Layer: core.
 */

import { lookup as dnsLookup } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';

import {
  blockedAddressMessage,
  blockedAddressReason,
  type BlockedAddressReason,
} from './private-address';

/** The destination is one this platform does not connect to. Never worth a retry. */
export class BlockedTargetError extends Error {
  readonly code = 'DF_BLOCKED_ADDRESS';
  constructor(
    readonly reason: BlockedAddressReason,
    message: string,
  ) {
    super(message);
    this.name = 'BlockedTargetError';
  }
}

export class RequestTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`that address did not answer within ${timeoutMs / 1000}s`);
    this.name = 'RequestTimeoutError';
  }
}

type Resolve = (
  hostname: string,
  options: { all: true; family?: number },
  callback: (
    error: NodeJS.ErrnoException | null,
    addresses: { address: string; family: number }[],
  ) => void,
) => void;

export interface TargetPolicy {
  /** This machine only, and only for development. See `loopbackAllowed`. */
  readonly allowLoopback?: boolean;
}

export interface GuardedRequest extends TargetPolicy {
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  /** Until the response headers arrive, name lookup included. */
  readonly timeoutMs: number;
  /** The name lookup. Replaced only by a test. */
  readonly resolve?: Resolve;
}

/**
 * Whether deliveries may go to this machine: `DF_WEBHOOK_ALLOW_LOOPBACK=true`,
 * for a receiver somebody is writing on their own laptop. Production ignores it.
 */
export function loopbackAllowed(env: string, setting: string | undefined): boolean {
  return env !== 'production' && setting?.trim().toLowerCase() === 'true';
}

function refusalFor(address: string, policy: TargetPolicy): BlockedAddressReason | null {
  const reason = blockedAddressReason(address, isIP(address) === 6 ? 6 : 4);
  return reason === 'loopback' && policy.allowLoopback ? null : reason;
}

/**
 * Refuses a URL whose host is already a blocked ADDRESS.
 *
 * Node connects straight to a literal without calling `lookup`, so
 * `http://169.254.169.254/` would otherwise go out unchecked. A literal cannot
 * change between a check and a connection, so checking it here is complete.
 */
export function assertTargetAllowed(url: URL, policy: TargetPolicy = {}): void {
  const literal = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(literal) === 0) return;
  const reason = refusalFor(literal, policy);
  if (reason) throw new BlockedTargetError(reason, `${literal} — ${blockedAddressMessage(reason)}`);
}

/**
 * Names that only mean something inside a network.
 *
 * For the form somebody is typing into. It is a courtesy and not the guard: a
 * public name can point at a private address, which only the connection knows.
 */
export function isInternalHostname(hostname: string): boolean {
  const name = hostname.toLowerCase().replace(/\.$/, '');
  if (isIP(name.replace(/^\[|\]$/g, ''))) return false;
  return !name.includes('.') || /\.(localhost|local|internal|intranet|lan|corp|home|home\.arpa)$/.test(name);
}

/** A `lookup` that answers with checked addresses, or not at all. */
function guardedLookup(policy: TargetPolicy, resolve: Resolve) {
  return (
    hostname: string,
    options: { all?: boolean; family?: number },
    callback: (error: Error | null, address?: unknown, family?: number) => void,
  ): void => {
    /**
     * Always resolved with `all`, whatever the caller asked for.
     *
     * Refusing when ANY answer is blocked is the right severity: a name that
     * answers with a public address and a private one is being used to reach
     * the private one, and taking only the first would let the order of a DNS
     * response decide whether the check runs.
     */
    const wanted = { all: true as const, ...(options.family ? { family: options.family } : {}) };
    resolve(hostname, wanted, (error, addresses) => {
      if (error) return callback(error);

      for (const { address } of addresses) {
        const reason = refusalFor(address, policy);
        // The address is left out: whoever chose the name would learn how this
        // network's own names resolve.
        if (reason) {
          return callback(
            new BlockedTargetError(
              reason,
              `${hostname} resolves to an address that is refused — ${blockedAddressMessage(reason)}`,
            ),
          );
        }
      }

      const first = addresses[0];
      if (!first) return callback(new Error(`${hostname} did not resolve`));
      return options.all ? callback(null, addresses) : callback(null, first.address, first.family);
    });
  };
}

/** Sends it, and resolves with the response as soon as its headers arrive. */
export function guardedRequest(url: URL, options: GuardedRequest): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    assertTargetAllowed(url, options);

    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      method: options.method,
      headers: options.headers,
      lookup: guardedLookup(options, options.resolve ?? (dnsLookup as Resolve)) as never,
      // Its own connection. A pooled one was opened by somebody else's rules.
      agent: false,
      timeout: options.timeoutMs,
    });

    const expire = () => request.destroy(new RequestTimeoutError(options.timeoutMs));
    // The socket's own timeout measures silence, which a server that sends one
    // byte a second never reaches.
    const deadline = setTimeout(expire, options.timeoutMs);

    request.on('timeout', expire);
    request.on('error', (error) => {
      clearTimeout(deadline);
      reject(error);
    });
    request.on('response', (response) => {
      clearTimeout(deadline);
      resolve(response);
    });
    request.end(options.body);
  });
}
