/**
 * Web · lib/notification-pages.ts
 * The pages inside Notifications, by the word in their address.
 * Layer: web/lib (pure).
 */

export type NotificationPage = 'customer' | 'staff' | 'webhooks';

export const isNotificationPage = (part: string | undefined): part is NotificationPage =>
  part === 'customer' || part === 'staff' || part === 'webhooks';
