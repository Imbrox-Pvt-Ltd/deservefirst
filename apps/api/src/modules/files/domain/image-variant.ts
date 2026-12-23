/**
 * Files · domain/image-variant.ts
 * The sized copy of an image an address asks for.
 *
 * The parameters are exactly what the storefront's `image_url` filter writes —
 * width, height, crop, format, pad_color — so a theme's `srcset` is answered
 * with images of those widths. Anything unrecognised is ignored, never an
 * error: a page with one odd parameter should still show its picture.
 * Layer: domain.
 */

export type VariantFormat = 'jpeg' | 'png' | 'webp';
export type Crop = 'top' | 'center' | 'bottom' | 'left' | 'right';

export interface ImageVariant {
  readonly width: number | null;
  readonly height: number | null;
  readonly crop: Crop | null;
  /** Null keeps the original's format unless the browser accepts a better one. */
  readonly format: VariantFormat | null;
  readonly progressive: boolean;
  readonly padColor: string | null;
}

/** The widest copy made. Larger is the original's job. */
export const MAX_VARIANT_EDGE = 5760;

const CROPS: readonly string[] = ['top', 'center', 'bottom', 'left', 'right'];
const FORMATS: Readonly<Record<string, VariantFormat>> = {
  jpg: 'jpeg', pjpg: 'jpeg', png: 'png', webp: 'webp',
};
/** Animated and vector sources are served as they are. */
const RESIZABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

export const isResizable = (mimeType: string): boolean => RESIZABLE.has(mimeType);

export function variantFrom(query: URLSearchParams): ImageVariant | null {
  const edge = (name: string): number | null => {
    const value = query.get(name) ?? '';
    return /^\d{1,5}$/.test(value) && Number(value) > 0 ? Math.min(Number(value), MAX_VARIANT_EDGE) : null;
  };
  const crop = query.get('crop') ?? '';
  const format = query.get('format') ?? '';
  const pad = query.get('pad_color') ?? '';
  const variant: ImageVariant = {
    width: edge('width'),
    height: edge('height'),
    crop: CROPS.includes(crop) ? (crop as Crop) : null,
    format: FORMATS[format] ?? null,
    progressive: format === 'pjpg',
    padColor: /^[0-9a-f]{6}$/i.test(pad) ? pad.toLowerCase() : null,
  };
  return variant.width === null && variant.height === null && variant.format === null ? null : variant;
}

export interface FocalPoint {
  /** Whole percentages of the image, from its top left. */
  readonly x: number;
  readonly y: number;
}

/** The largest box of the wanted shape, held as near the point as fits. */
export function cropBox(
  source: { readonly width: number; readonly height: number },
  target: { readonly width: number; readonly height: number },
  point: FocalPoint,
): { readonly left: number; readonly top: number; readonly width: number; readonly height: number } {
  const scale = Math.min(source.width / target.width, source.height / target.height);
  const width = Math.max(1, Math.min(source.width, Math.round(target.width * scale)));
  const height = Math.max(1, Math.min(source.height, Math.round(target.height * scale)));
  const held = (centre: number, size: number, limit: number) =>
    Math.round(Math.min(Math.max(centre - size / 2, 0), limit - size));
  return {
    left: held((point.x / 100) * source.width, width, source.width),
    top: held((point.y / 100) * source.height, height, source.height),
    width,
    height,
  };
}

const CROP_POINTS: Readonly<Record<Crop, FocalPoint>> = {
  top: { x: 50, y: 0 },
  bottom: { x: 50, y: 100 },
  left: { x: 0, y: 50 },
  right: { x: 100, y: 50 },
  center: { x: 50, y: 50 },
};

/**
 * What a crop holds on to. `center` is the merchant's point when they chose
 * one; an edge is an instruction from the theme and is followed as written.
 */
export function cropPoint(crop: Crop, focal: FocalPoint | null): FocalPoint {
  return crop === 'center' && focal ? focal : CROP_POINTS[crop];
}
