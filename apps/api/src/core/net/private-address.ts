/**
 * Core · net/private-address.ts
 * Which IP addresses this platform will not open a connection to.
 *
 * **B47-002.** The catalogue import needs to fetch an image from a URL a
 * merchant pasted, and a server that fetches a caller-supplied URL is a
 * request-forgery surface: the caller chooses the destination and the request
 * leaves from inside the network, carrying whatever the network trusts. The
 * classic targets are the loopback interface (an admin API bound to localhost),
 * the private ranges (a database, a dashboard, another tenant's service), and
 * the cloud metadata address, which hands out credentials to anything that asks.
 *
 * This is a pure decision about an address, kept apart from the fetching so it
 * can be tested exhaustively and so the connection code has one question to ask.
 *
 * Deliberately a DENY list of address ranges rather than an allow list of
 * hostnames: a merchant's images are on hosts nobody can enumerate in advance,
 * and the thing that must be enumerable is what the platform refuses to reach.
 * Layer: core.
 */

import { isIP } from 'node:net';

/** Why an address was refused, in words a merchant's error can carry. */
export type BlockedAddressReason =
  | 'loopback'
  | 'private'
  | 'link-local'
  | 'cloud-metadata'
  | 'unspecified'
  | 'multicast'
  | 'reserved';

/**
 * The reason this address may not be connected to, or null.
 *
 * IPv4 and IPv6 both, because a host that resolves to `::1` is the same attack
 * as one that resolves to `127.0.0.1`.
 */
export function blockedAddressReason(address: string, family: 4 | 6): BlockedAddressReason | null {
  const value = address.trim().toLowerCase();

  if (family === 6) {
    const groups = ipv6Groups(value);
    if (!groups) return 'reserved';
    const [a, b, c, d, e, f, g, h] = groups as [
      number, number, number, number, number, number, number, number,
    ];
    const v4 = (high: number, low: number) =>
      blockedAddressReason(`${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`, 4);

    /**
     * An IPv4 address written as IPv6, in any spelling.
     *
     * `::ffff:127.0.0.1` reaches the loopback interface exactly as `127.0.0.1`
     * does, and so do its hex form, the translated `::ffff:0:…`, the 64:ff9b
     * gateway prefix and a 2002: tunnel. All are judged by the v4 rules. Read
     * as numbers rather than matched as text, because one address has many
     * spellings and a pattern only ever knows some of them.
     */
    const zeroTo4 = (a | b | c | d) === 0;
    if (zeroTo4 && (e | f | g) === 0 && h <= 1) return h === 1 ? 'loopback' : 'unspecified';
    if (zeroTo4 && ((e === 0 && (f === 0 || f === 0xffff)) || (e === 0xffff && f === 0))) return v4(g, h);
    if (a === 0x64 && b === 0xff9b && (c | d | e | f) === 0) return v4(g, h);
    if (a === 0x2002) return v4(b, c);

    if (a >= 0xff00) return 'multicast';
    // fe80::/10 — link-local, which is where IPv6 neighbours live.
    if ((a & 0xffc0) === 0xfe80) return 'link-local';
    // fc00::/7, and the fec0::/10 it replaced: IPv6's answer to 10.0.0.0/8.
    if ((a & 0xfe00) === 0xfc00 || (a & 0xffc0) === 0xfec0) return 'private';
    // Only 2000::/3 is the public internet. Within it, 2001::/23 is protocol
    // machinery (tunnels among it), and the last two are for documentation.
    if ((a & 0xe000) !== 0x2000) return 'reserved';
    if ((a === 0x2001 && b < 0x200) || (a === 0x2001 && b === 0xdb8) || (a === 0x3fff && b < 0x1000)) {
      return 'reserved';
    }
    return null;
  }

  const octets = value.split('.').map((part) => Number(part));
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    // Not an address this code understands. Refused rather than allowed: the
    // safe answer to "I cannot tell" is no.
    return 'reserved';
  }

  const [a = 0, b = 0, c = 0, d = 0] = octets;

  if (a === 0) return 'unspecified';
  if (a === 127) return 'loopback';
  if (a === 10) return 'private';
  if (a === 172 && b >= 16 && b <= 31) return 'private';
  if (a === 192 && b === 168) return 'private';
  /**
   * 169.254.0.0/16 is link-local, and 169.254.169.254 inside it is the cloud
   * metadata service on every major provider — the single most valuable target
   * of a request-forgery bug, because it answers with credentials. Named
   * separately so the refusal says which one it was.
   */
  if (a === 169 && b === 254) {
    return c === 169 && d === 254 ? 'cloud-metadata' : 'link-local';
  }
  // One cloud answers its machines' own questions here, from a public range.
  if (a === 168 && b === 63 && c === 129 && d === 16) return 'cloud-metadata';
  // 100.64.0.0/10 — carrier-grade NAT, which is internal space in practice.
  if (a === 100 && b >= 64 && b <= 127) return 'private';
  // 192.0.0.0/24, 192.0.2.0/24, 198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return 'reserved';
  if (a === 198 && (b === 18 || b === 19)) return 'reserved';
  if (a === 198 && b === 51 && c === 100) return 'reserved';
  if (a === 203 && b === 0 && c === 113) return 'reserved';
  if (a >= 224 && a <= 239) return 'multicast';
  // 240.0.0.0/4 — reserved, including 255.255.255.255.
  if (a >= 240) return 'reserved';

  return null;
}

/** The eight numbers of an IPv6 address, or null when it is not one. */
function ipv6Groups(value: string): number[] | null {
  if (isIP(value) !== 6) return null;
  // The zone names an interface on this machine and is not part of the address.
  // slow-pattern: `isIP` accepted it, so it is an address and short.
  let text = value.replace(/%.*$/, '');
  // slow-pattern: the same address, still short.
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (dotted) {
    const [w = 0, x = 0, y = 0, z = 0] = dotted.slice(1).map(Number);
    text = `${text.slice(0, dotted.index)}${((w << 8) | x).toString(16)}:${((y << 8) | z).toString(16)}`;
  }
  const [head = '', tail] = text.split('::');
  const parse = (part: string) => (part === '' ? [] : part.split(':').map((group) => Number.parseInt(group, 16)));
  const before = parse(head);
  const after = parse(tail ?? '');
  return [...before, ...Array<number>(8 - before.length - after.length).fill(0), ...after];
}

/** The sentence a merchant sees. Names the shape of the problem, not their network. */
export function blockedAddressMessage(reason: BlockedAddressReason): string {
  switch (reason) {
    case 'cloud-metadata':
      return 'that address is this server’s own metadata service';
    case 'loopback':
      return 'that address is this server itself';
    case 'private':
    case 'link-local':
      return 'that address is on a private network this store cannot reach out to';
    case 'multicast':
      return 'that is a multicast address, not a web server';
    case 'unspecified':
    case 'reserved':
      return 'that address is not one this platform will connect to';
  }
}
