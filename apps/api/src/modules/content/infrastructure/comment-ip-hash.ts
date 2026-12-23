/**
 * Content · infrastructure/comment-ip-hash.ts
 * Recognising a repeat sender without keeping their address.
 *
 * A bare SHA-256 of an IPv4 address is reversible in minutes by hashing all
 * four billion. So this is keyed with a secret that is not in the database, and
 * the store is part of the input: one visitor's hash in two shops does not
 * match, and nobody can follow a person between merchants.
 * Layer: infrastructure.
 */

import { createHmac } from 'node:crypto';

export function commentIpHasher(secret: string): (storeId: string, ip: string) => string {
  // Derived, so this key is never the one that signs sessions.
  const key = createHmac('sha256', secret).update('content.comment-ip.v1').digest();
  return (storeId, ip) => createHmac('sha256', key).update(`${storeId}\n${ip}`).digest('hex');
}
