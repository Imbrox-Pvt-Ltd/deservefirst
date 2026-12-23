/**
 * Storefront · domain/safe-url.ts
 * Whether an address somebody typed may become a link.
 * Layer: domain.
 */

/**
 * A URL a theme or a merchant supplied, if it is one we will put in an attribute.
 *
 * `javascript:` and `data:` are the two that turn an `href` into code. Relative
 * and protocol-relative URLs are fine and extremely common in themes, so the
 * check is on the scheme rather than on the shape.
 */
export function safeUrl(value: string): string {
  const trimmed = value.trim();
  // Control characters are stripped first: `java\nscript:` is a real bypass.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed.replace(/[\u0000-\u0020]/g, ''));
  if (scheme) {
    const protocol = (scheme[1] as string).toLowerCase();
    if (protocol !== 'http' && protocol !== 'https' && protocol !== 'mailto' && protocol !== 'tel') {
      return '';
    }
  }
  return trimmed;
}
