/**
 * Content · domain/followable-url.ts
 * Whether an address may be stored where a theme will make it a link.
 *
 * Web, email, phone, and a place in the store itself: `/pages/about`. Anything
 * else is either a mistake or a script.
 * Layer: domain (pure).
 */

const FOLLOWABLE = new Set(['http:', 'https:', 'mailto:', 'tel:']);

export function isFollowable(text: string): boolean {
  // The URL parser drops these silently, so the stored text would not be what was checked.
  if (/[\s\u0000-\u001f"<>]/.test(text)) return false;
  // `//host` and `/\host` leave the store, whatever they look like.
  if (text.startsWith('/')) return !/^\/[\/\\]/.test(text);
  try {
    return FOLLOWABLE.has(new URL(text).protocol);
  } catch {
    return false;
  }
}
