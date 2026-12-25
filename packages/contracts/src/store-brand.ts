/**
 * Contracts · store-brand.ts
 * What a store's brand is made of: its pictures, colours, words and profiles.
 *
 * Shared because the API refuses by these limits, the form counts by them, and
 * a theme reads the same names under `shop.brand`.
 * Layer: contracts (pure).
 */

export const BRAND_IMAGES = ['logo', 'squareLogo', 'coverImage'] as const;
export type BrandImage = (typeof BRAND_IMAGES)[number];

export const BRAND_COLORS = ['primary', 'primaryText', 'secondary', 'secondaryText'] as const;
export type BrandColor = (typeof BRAND_COLORS)[number];

/**
 * The networks a profile can be linked for, by the key a theme reads, and the
 * hosts such a link may lead to. Any subdomain of a host counts.
 */
export const SOCIAL_NETWORKS = {
  facebook: { label: 'Facebook', hosts: ['facebook.com', 'fb.com'] },
  instagram: { label: 'Instagram', hosts: ['instagram.com'] },
  tiktok: { label: 'TikTok', hosts: ['tiktok.com'] },
  youtube: { label: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
  twitter: { label: 'X (Twitter)', hosts: ['x.com', 'twitter.com'] },
  pinterest: { label: 'Pinterest', hosts: ['pinterest.com', 'pinterest.ca', 'pinterest.co.uk', 'pinterest.fr', 'pinterest.de', 'pin.it'] },
  linkedin: { label: 'LinkedIn', hosts: ['linkedin.com'] },
  snapchat: { label: 'Snapchat', hosts: ['snapchat.com'] },
  tumblr: { label: 'Tumblr', hosts: ['tumblr.com'] },
  vimeo: { label: 'Vimeo', hosts: ['vimeo.com'] },
} as const;
export type SocialNetwork = keyof typeof SOCIAL_NETWORKS;
export const SOCIAL_NETWORK_KEYS = Object.keys(SOCIAL_NETWORKS) as readonly SocialNetwork[];

export const BRAND_LIMITS = { slogan: 80, shortDescription: 150, link: 2_048 } as const;

/** As it is stored. Every part is null, or missing, until somebody fills it. */
export interface StoreBrand {
  /** Ids of pictures in the store's own library. */
  readonly images: Readonly<Record<BrandImage, string | null>>;
  /** `#rrggbb`. */
  readonly colors: Readonly<Record<BrandColor, string | null>>;
  readonly slogan: string | null;
  readonly shortDescription: string | null;
  readonly socialLinks: Readonly<Partial<Record<SocialNetwork, string>>>;
}

/** What the screen shows of a chosen picture. */
export interface BrandPicture {
  readonly id: string;
  readonly url: string;
  readonly alt: string;
}

/** What `GET /auth/store-brand` answers. A picture since deleted is null in `pictures`. */
export interface StoreBrandDto extends StoreBrand {
  readonly pictures: Readonly<Record<BrandImage, BrandPicture | null>>;
}

/** `#abc` and `#AABBCC` as `#aabbcc`; null for anything that is no colour. */
export function brandColorFrom(value: string): string | null {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1]?.toLowerCase();
  if (!hex) return null;
  return `#${hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex}`;
}

/** A profile's address on its own network, https alone; null for any other. */
export function socialLinkFrom(network: SocialNetwork, value: string): string | null {
  const typed = value.trim();
  if (typed.length > BRAND_LIMITS.link || /[\s\\]/.test(typed)) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!SOCIAL_NETWORKS[network].hosts.some((known) => host === known || host.endsWith(`.${known}`))) return null;
  url.protocol = 'https:';
  return url.href;
}

export const EMPTY_BRAND: StoreBrand = {
  images: { logo: null, squareLogo: null, coverImage: null },
  colors: { primary: null, primaryText: null, secondary: null, secondaryText: null },
  slogan: null,
  shortDescription: null,
  socialLinks: {},
};

type Json = Readonly<Record<string, unknown>>;
const recordOf = (value: unknown): Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : {};
const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

/** The stored column. Whatever is not understood is as good as not filled in. */
export function readStoreBrand(stored: unknown): StoreBrand {
  let value: unknown = stored;
  if (typeof stored === 'string') {
    try {
      value = JSON.parse(stored);
    } catch {
      return EMPTY_BRAND;
    }
  }
  const held = recordOf(value);
  const images = recordOf(held.images);
  const colors = recordOf(held.colors);
  const links = recordOf(held.socialLinks);
  return {
    images: Object.fromEntries(BRAND_IMAGES.map((key) => [key, text(images[key])])) as StoreBrand['images'],
    colors: Object.fromEntries(BRAND_COLORS.map((key) => [key, brandColorFrom(text(colors[key]) ?? '')])) as StoreBrand['colors'],
    slogan: text(held.slogan),
    shortDescription: text(held.shortDescription),
    socialLinks: Object.fromEntries(
      SOCIAL_NETWORK_KEYS.flatMap((network) => {
        const link = socialLinkFrom(network, text(links[network]) ?? '');
        return link ? [[network, link]] : [];
      }),
    ),
  };
}

