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
 * as one that resolves to `127.0.0.1`, and an IPv6-mapped IPv4 address
 * (`::ffff:127.0.0.1`) is that attack wearing a hat — it is unwrapped before
 * the v4 rules run rather than being matched as a string.
 */
export function blockedAddressReason(address: string, family: 4 | 6): BlockedAddressReason | null {
  const value = address.trim().toLowerCase();

  if (family === 6) {
    /**
     * An IPv4 address written as IPv6, in either spelling.
     *
     * `::ffff:127.0.0.1` reaches the loopback interface exactly as
     * `127.0.0.1` does — and `new URL()` rewrites it to `::ffff:7f00:1`, which
     * is the same address in hex. Matching only the dotted spelling was a real
     * gap: the test that dressed loopback as IPv6 failed against the first
     * version of this file, because by the time the URL had been parsed the
     * dots were gone. Both spellings are unwrapped and judged by the v4 rules.
     */
    const embedded = embeddedIpv4(value);
    if (embedded) return blockedAddressReason(embedded, 4);

    if (value === '::' ) return 'unspecified';
    if (value === '::1') return 'loopback';
    // fe80::/10 — link-local, which is where IPv6 neighbours live.
    if (/^fe[89ab][0-9a-f]:/.test(value)) return 'link-local';
    // fc00::/7 — unique local addresses, the IPv6 answer to 10.0.0.0/8.
    if (/^f[cd][0-9a-f]{2}:/.test(value)) return 'private';
    // ff00::/8 — multicast.
    if (value.startsWith('ff')) return 'multicast';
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

/**
 * The IPv4 address inside an IPv6 one, or null.
 *
 * Covers `::ffff:127.0.0.1`, its hex form `::ffff:7f00:1`, and the deprecated
 * IPv4-compatible `::7f00:1`. All three reach the v4 address they contain, so
 * all three are that address as far as this decision is concerned.
 */
function embeddedIpv4(value: string): string | null {
  const dotted = /^::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (dotted?.[1]) return dotted[1];

  const hex = /^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(value);
  if (!hex?.[1] || !hex[2]) return null;

  const high = Number.parseInt(hex[1], 16);
  const low = Number.parseInt(hex[2], 16);
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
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
