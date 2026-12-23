/**
 * Config · trusted-proxies.ts
 * Whose word is taken for a visitor's address and scheme.
 *
 * Behind a proxy every connection comes from the proxy, and the visitor is in
 * headers that anybody can write. They are read only when the connection comes
 * from an address in TRUSTED_PROXIES.
 *
 * Addresses, and no number of hops: a number trusts whoever connects, so one
 * port left open lets a stranger choose their own address.
 *
 * Not in `index.ts`: middleware loads that, and has no `node:net`.
 * Layer: config (no framework, no I/O).
 */

import { BlockList, isIP } from 'node:net';

export type Trusts = (address: string | undefined) => boolean;

/** `::ffff:10.0.0.1` is how a dual-stack socket writes 10.0.0.1. */
const plain = (address: string): string => address.replace(/^::ffff:(?=\d+\.)/i, '');
const family = (address: string) => (isIP(address) === 6 ? 'ipv6' : 'ipv4');

/** Nobody, unless TRUSTED_PROXIES says so. A mistake in it stops the start. */
export function trustedProxies(env: Readonly<Record<string, string | undefined>>): Trusts {
  const list = new BlockList();
  for (const entry of (env.TRUSTED_PROXIES ?? '').split(',').map((part) => part.trim()).filter(Boolean)) {
    const [address = '', length, ...rest] = entry.split('/');
    const bits = length === undefined ? null : /^\d{1,3}$/.test(length) ? Number(length) : NaN;
    const most = isIP(address) === 6 ? 128 : 32;
    if (!isIP(address) || rest.length > 0 || (bits !== null && !(bits >= 1 && bits <= most))) {
      throw new Error(
        `TRUSTED_PROXIES has "${entry}". Use addresses or ranges separated by commas, ` +
          'such as 127.0.0.1,10.0.0.0/8. A range of everybody is not accepted.',
      );
    }
    if (bits === null) list.addAddress(address, family(address));
    else list.addSubnet(address, bits, family(address));
  }
  return (address) => {
    const from = plain(address ?? '');
    return isIP(from) !== 0 && list.check(from, family(from));
  };
}

export interface Visitor {
  readonly address: string;
  /** Null when nobody trusted named one: the connection's own scheme stands. */
  readonly scheme: 'http' | 'https' | null;
}

const entries = (header: string | readonly string[] | undefined): string[] =>
  String(header ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);

/**
 * Who is at the other end.
 *
 * Read from the right, because each proxy adds the address it saw. The first
 * one that is not a proxy is the visitor; what is left of it, they wrote.
 */
export function visitorOf(
  peer: string | undefined,
  headers: Readonly<Record<string, string | string[] | undefined>>,
  trusts: Trusts,
): Visitor {
  let address = plain(peer ?? '');
  if (!trusts(address)) return { address, scheme: null };

  for (const hop of entries(headers['x-forwarded-for']).reverse()) {
    if (isIP(plain(hop)) === 0) break;
    address = plain(hop);
    if (!trusts(address)) break;
  }
  const scheme = entries(headers['x-forwarded-proto']).at(-1)?.toLowerCase();
  return { address, scheme: scheme === 'https' || scheme === 'http' ? scheme : null };
}
