/**
 * Storefront · application/notice-room.ts
 * How many emails about contact messages may still go out.
 *
 * Counts letters and not stored messages, which whoever runs the store can
 * delete. Per address across every store as well, or one person could be
 * written to from a hundred stores opened for it.
 * Layer: application.
 */

import { createHash } from 'node:crypto';

import { rateLimitBuckets, type RateLimiter } from '../../core/rate-limit/rate-limiter';
import type { ContactNoticePorts } from './contact-notice';

export function noticeRoom(limiter: RateLimiter, storeId: string): ContactNoticePorts['room'] {
  const { contactMail, contactSummary, mailPerRecipient } = rateLimitBuckets;
  const hash = (address: string) => createHash('sha256').update(address).digest('hex');
  const may = async (key: string, spec: Parameters<RateLimiter['check']>[1]) =>
    (await limiter.check(`contact-mail:${key}`, spec)).allowed;
  return {
    message: () => may(`store:${storeId}`, contactMail),
    letter: (address) => may(`to:${hash(address)}`, contactMail),
    // The store's own count first, so that a store told already takes nothing from the others.
    summary: async (address) =>
      (await may(`summary:${storeId}:${hash(address)}`, contactSummary)) &&
      may(`summaries-to:${hash(address)}`, mailPerRecipient),
  };
}
