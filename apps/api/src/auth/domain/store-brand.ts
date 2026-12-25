/**
 * Auth · domain/store-brand.ts
 * What a store may say its brand is, and how one change is laid over the rest.
 *
 * Whoever saves sends only what they changed, so two people who fill in
 * different parts at once keep both. Null clears a part.
 * Layer: domain (pure).
 */

import {
  BRAND_COLORS,
  BRAND_IMAGES,
  BRAND_LIMITS,
  SOCIAL_NETWORK_KEYS,
  brandColorFrom,
  socialLinkFrom,
  type BrandColor,
  type BrandImage,
  type SocialNetwork,
  type StoreBrand,
} from '@deservefirst/contracts';

/** What is wrong with one part of it. The API answers 422 with the reason. */
export class StoreBrandInvalid extends Error {
  readonly status = 422;
  readonly code = 'validation_failed';
  constructor(
    readonly pointer: string,
    message: string,
    readonly reason: string,
    readonly params: Readonly<Record<string, string | number>> = {},
  ) {
    super(message);
    this.name = 'StoreBrandInvalid';
  }
}

type Json = Readonly<Record<string, unknown>>;

/** Only what was sent. */
export interface StoreBrandPatch {
  readonly images: Readonly<Partial<Record<BrandImage, string | null>>>;
  readonly colors: Readonly<Partial<Record<BrandColor, string | null>>>;
  readonly slogan?: string | null;
  readonly shortDescription?: string | null;
  readonly socialLinks: Readonly<Partial<Record<SocialNetwork, string | null>>>;
}

/** Reads a request. A name nobody knows is refused, or a misspelt one would look saved. */
export function brandPatchFrom(body: Json): StoreBrandPatch {
  known(body, ['images', 'colors', 'slogan', 'shortDescription', 'socialLinks'], '');
  const images = part(body, 'images', BRAND_IMAGES);
  const colors = part(body, 'colors', BRAND_COLORS);
  const socialLinks = part(body, 'socialLinks', SOCIAL_NETWORK_KEYS);

  return {
    images: each(images, 'images', (_key, value) => value),
    colors: each(colors, 'colors', (key, value) => {
      const color = brandColorFrom(value);
      if (!color) throw new StoreBrandInvalid(`colors.${key}`, 'A colour is six digits after a #, as in #1a7f5a.', 'brand.error.color');
      return color;
    }),
    ...line(body, 'slogan', BRAND_LIMITS.slogan),
    ...line(body, 'shortDescription', BRAND_LIMITS.shortDescription),
    socialLinks: each(socialLinks, 'socialLinks', (network, value) => {
      const link = socialLinkFrom(network, value);
      if (!link) throw new StoreBrandInvalid(`socialLinks.${network}`, 'That is not the address of a profile there.', 'brand.error.link');
      return link;
    }),
  };
}

function known(body: Json, names: readonly string[], within: string): void {
  const stray = Object.keys(body).find((name) => !names.includes(name));
  if (stray !== undefined) throw new StoreBrandInvalid(`${within}${stray}`.slice(0, 80), 'This is not a part of a brand.', 'brand.error.unknown');
}

function part<K extends string>(body: Json, name: string, keys: readonly K[]): Partial<Record<K, unknown>> {
  const value = body[name];
  if (value === undefined) return {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new StoreBrandInvalid(name, 'This names each part and its value.', 'brand.error.unknown');
  }
  known(value as Json, keys, `${name}.`);
  return value as Partial<Record<K, unknown>>;
}

function each<K extends string>(
  sent: Partial<Record<K, unknown>>,
  within: string,
  read: (key: K, value: string) => string,
): Partial<Record<K, string | null>> {
  return Object.fromEntries(
    (Object.entries(sent) as [K, unknown][])
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => {
        if (value !== null && typeof value !== 'string') {
          throw new StoreBrandInvalid(`${within}.${key}`, 'This is a piece of text.', 'brand.error.unknown');
        }
        const said = (value ?? '').trim();
        return [key, said === '' ? null : read(key, said)];
      }),
  ) as Partial<Record<K, string | null>>;
}

function line(body: Json, name: 'slogan' | 'shortDescription', max: number): Pick<StoreBrandPatch, 'slogan' | 'shortDescription'> {
  const value = body[name];
  if (value === undefined) return {};
  if (value !== null && typeof value !== 'string') throw new StoreBrandInvalid(name, 'This is a piece of text.', 'brand.error.unknown');
  const said = (value ?? '').replace(/\s+/g, ' ').trim();
  if ([...said].length > max) throw new StoreBrandInvalid(name, `At most ${max} characters.`, 'brand.error.tooLong', { max });
  return { [name]: said === '' ? null : said };
}

export function applyBrandPatch(brand: StoreBrand, patch: StoreBrandPatch): StoreBrand {
  const links = Object.entries({ ...brand.socialLinks, ...patch.socialLinks }).filter(([, link]) => link !== null);
  return {
    images: { ...brand.images, ...patch.images } as StoreBrand['images'],
    colors: { ...brand.colors, ...patch.colors } as StoreBrand['colors'],
    slogan: patch.slogan === undefined ? brand.slogan : patch.slogan,
    shortDescription: patch.shortDescription === undefined ? brand.shortDescription : patch.shortDescription,
    socialLinks: Object.fromEntries(links) as StoreBrand['socialLinks'],
  };
}

/** The names of what differs, for the store's history. */
export function brandChanges(before: StoreBrand, after: StoreBrand): readonly string[] {
  return [
    ...BRAND_IMAGES.filter((key) => before.images[key] !== after.images[key]),
    ...(BRAND_COLORS.some((key) => before.colors[key] !== after.colors[key]) ? ['colors'] : []),
    ...(before.slogan !== after.slogan ? ['slogan'] : []),
    ...(before.shortDescription !== after.shortDescription ? ['shortDescription'] : []),
    ...(SOCIAL_NETWORK_KEYS.some((key) => before.socialLinks[key] !== after.socialLinks[key]) ? ['socialLinks'] : []),
  ];
}
