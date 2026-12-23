/**
 * Web · lib/unread-messages.ts
 * How many contact messages nobody has opened, for the menu.
 * Layer: web/lib (server).
 */

import { apiFetch } from './api';
import { moduleAccess } from './module-access';

/** None when it cannot be asked: the menu is drawn either way. */
export async function unreadMessages(permissions: readonly string[]): Promise<number> {
  if (!permissions.includes('store.messages.read')) return 0;
  const access = await moduleAccess();
  if (!access.some((entry) => entry.id === 'storefront' && entry.available)) return 0;
  try {
    return (await apiFetch<{ unread: number }>('/storefront/contact-messages/unread')).data.unread;
  } catch {
    return 0;
  }
}
