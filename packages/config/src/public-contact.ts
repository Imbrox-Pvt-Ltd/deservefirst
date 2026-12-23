/**
 * Config · public-contact.ts
 * Where a person may be sent: the operator's own site and support address, and
 * the address every store has from the start.
 *
 * `branding` holds examples until somebody replaces them, and an example is a
 * link that cannot work. So each is null unless it was set, here or there, and
 * whoever shows it leaves it out.
 * Layer: config (no framework, no I/O).
 */

import { branding } from './branding';

type Env = Readonly<Record<string, string | undefined>>;

export interface PublicContact {
  /** `https://example.com`, or null. */
  readonly site: string | null;
  /** `help@example.com`, or null. */
  readonly support: string | null;
}

/** Reserved for examples: nothing ever answers there. */
const isExample = (host: string): boolean => /(?:^|\.)example$/i.test(host);

export function publicSite(value: string | undefined): string | null {
  const address = value?.trim() ?? '';
  if (!URL.canParse(address)) return null;
  const { protocol, hostname } = new URL(address);
  return /^https?:$/.test(protocol) && !isExample(hostname) ? address.replace(/\/$/, '') : null;
}

export function supportAddress(value: string | undefined): string | null {
  const address = value?.trim() ?? '';
  const [name, host, ...more] = address.split('@');
  if (!name || !host || more.length > 0 || /[\s<>"]/.test(address)) return null;
  return isExample(host) ? null : address;
}

export function publicContact(env: Env): PublicContact {
  return {
    site: publicSite(env.DF_PUBLIC_SITE_URL) ?? publicSite(`https://${branding.domains.marketing}`),
    support: supportAddress(env.DF_SUPPORT_EMAIL) ?? supportAddress(branding.supportEmail),
  };
}

/**
 * A store's own address as a person types it, or null while the operator has
 * not said where stores live. The admin and the API must be given the same
 * settings: the API is what answers there.
 */
export function storeAddress(handle: string, env: Env): string | null {
  const host = (env.DF_STOREFRONT_HOST?.trim() || branding.domains.storefront).toLowerCase();
  if (isExample(host)) return null;
  const port = env.DF_STOREFRONT_PORT?.trim();
  return `${handle}.${host}${port ? `:${port}` : ''}`;
}
