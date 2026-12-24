/**
 * Files · infrastructure/image-engine.ts
 * Sized copies of images, where this install can make them.
 *
 * The library that does it is not a dependency of the API. The admin's own
 * framework brings it along, so an install that has both has it, and it is
 * looked for rather than required: without it every address still answers, with
 * the original. Layer: infrastructure.
 */

import { createRequire } from 'node:module';
import { join } from 'node:path';

import { installRoot } from '../../../core/install-root';
import type { ImageEngine } from '../application/ports';
import { MAX_IMAGE_PIXELS, cropBox, cropPoint, type FocalPoint, type ImageVariant } from '../domain';

/** The part of the library's surface used here. */
interface Pipeline {
  rotate(): Pipeline;
  metadata(): Promise<{ width?: number; height?: number; orientation?: number }>;
  extract(box: { left: number; top: number; width: number; height: number }): Pipeline;
  resize(options: Record<string, unknown>): Pipeline;
  flatten(options: { background: string }): Pipeline;
  toFormat(format: string, options: Record<string, unknown>): Pipeline;
  timeout(options: { seconds: number }): Pipeline;
  toBuffer(): Promise<Buffer>;
}
type Library = ((body: Buffer, options: Record<string, unknown>) => Pipeline) & {
  concurrency(threads: number): number;
  cache(enabled: boolean): unknown;
  block(options: { operation: readonly string[] }): void;
  unblock(options: { operation: readonly string[] }): void;
};

/**
 * The only decoders a stranger's bytes may reach. The library picks one by
 * looking at the bytes, whatever the file is called, and it carries more: SVG,
 * TIFF and GIF among them, each a parser nobody here asked for.
 */
const DECODERS = ['Jpeg', 'Png', 'Webp', 'Heif'].map((name) => `VipsForeignLoad${name}`);
/** Ordinary copies take well under one. Past this the original is served. */
const LONGEST_SECONDS = 20;

function findLibrary(): Library | null {
  const here = createRequire(__filename);
  const places: (() => string)[] = [
    () => here.resolve('sharp'),
    () => {
      const web = createRequire(join(installRoot(), 'apps/web/package.json'));
      return createRequire(web.resolve('next/package.json')).resolve('sharp');
    },
  ];
  for (const place of places) {
    try {
      return here(place()) as Library;
    } catch {
      // Not installed there. Absence is an answer, not a failure.
    }
  }
  return null;
}

/** The engine this install has, or null. */
export function createImageEngine(library: Library | null = findLibrary()): ImageEngine | null {
  if (!library) return null;
  // One thread and no retained buffers: the API shares its machine.
  library.concurrency(1);
  library.cache(false);
  library.block({ operation: ['VipsForeignLoad'] });
  library.unblock({ operation: DECODERS });

  return {
    async resize(
      body: Buffer,
      variant: ImageVariant & { readonly format: 'jpeg' | 'png' | 'webp' },
      focal: FocalPoint | null,
    ): Promise<Buffer> {
      const open = () => library(body, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'error' });
      const stored = await open().metadata();
      // Orientation is applied first, so width and height mean what is seen.
      const turned = (stored.orientation ?? 1) >= 5;
      const source = {
        width: (turned ? stored.height : stored.width) ?? 1,
        height: (turned ? stored.width : stored.height) ?? 1,
      };
      let image = open().timeout({ seconds: LONGEST_SECONDS }).rotate();

      const { width, height } = variant;
      if (width !== null && height !== null && variant.padColor !== null) {
        image = image.resize({
          width, height, fit: 'contain', background: `#${variant.padColor}`, withoutEnlargement: true,
        });
      } else if (width !== null && height !== null && variant.crop !== null) {
        image = image
          .extract(cropBox(source, { width, height }, cropPoint(variant.crop, focal)))
          .resize({ width, height, fit: 'fill', withoutEnlargement: true });
      } else if (width !== null || height !== null) {
        // Both edges and no crop is a box to fit inside, never a distortion.
        image = image.resize({
          ...(width === null ? {} : { width }),
          ...(height === null ? {} : { height }),
          fit: 'inside',
          withoutEnlargement: true,
        });
      }

      if (variant.format === 'jpeg') {
        return image
          .flatten({ background: `#${variant.padColor ?? 'ffffff'}` })
          .toFormat('jpeg', { quality: 82, progressive: variant.progressive })
          .toBuffer();
      }
      return image.toFormat(variant.format, variant.format === 'webp' ? { quality: 80 } : {}).toBuffer();
    },
  };
}
