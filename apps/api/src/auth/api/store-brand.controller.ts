/**
 * Auth · api/store-brand.controller.ts
 * The store's brand, which Settings edits and a theme prints.
 *
 * A picture is chosen from the store's own library, so choosing one takes the
 * right to look in it. Without that right the rest can still be changed.
 * Layer: api.
 */

import { BRAND_IMAGES, type BrandPicture, type StoreBrand, type StoreBrandDto } from '@deservefirst/contracts';

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import { StoreBrandInvalid, applyBrandPatch, brandChanges, brandPatchFrom } from '../domain/store-brand';

export interface StoreBrandServices {
  get(storeId: string): Promise<StoreBrand | null>;
  change(
    storeId: string,
    apply: (brand: StoreBrand) => StoreBrand,
    saved: (before: StoreBrand, after: StoreBrand) => Promise<void>,
  ): Promise<StoreBrand | null>;
  /** A picture in this store's own library, or null. */
  picture(fileId: string): Promise<BrandPicture | null>;
  /** Writes in the store's history which parts changed. */
  record(storeId: string, changed: readonly string[]): Promise<void>;
}

const notFound = () =>
  Object.assign(new Error('This store is no longer here.'), { status: 404, code: 'not_found' });

export function storeBrandController(services: StoreBrandServices): ModuleController {
  const shown = async (brand: StoreBrand | null): Promise<StoreBrandDto> => {
    if (!brand) throw notFound();
    const pictures = await Promise.all(
      BRAND_IMAGES.map(async (key) => [key, brand.images[key] ? await services.picture(brand.images[key]) : null]),
    );
    return { ...brand, pictures: Object.fromEntries(pictures) as StoreBrandDto['pictures'] };
  };

  return controller('auth', [
    {
      method: 'GET',
      path: '/store-brand',
      permission: 'store.settings.read',
      handle: async (request: RouteRequest) => shown(await services.get(request.storeId as string)),
    },
    {
      method: 'PATCH',
      path: '/store-brand',
      permission: 'store.settings.manage',
      handle: async (request: RouteRequest) => {
        const storeId = request.storeId as string;
        const patch = brandPatchFrom(request.body);
        const now = await services.get(storeId);
        if (!now) throw notFound();
        for (const key of BRAND_IMAGES) {
          const id = patch.images[key];
          // The one it has may be gone from the library; leaving it is no choice of a picture.
          if (!id || id === now.images[key]) continue;
          if (!request.context.permissions.includes('files.read') || !(await services.picture(id))) {
            throw new StoreBrandInvalid(`images.${key}`, 'Choose a picture from this store’s files.', 'brand.error.image');
          }
        }
        return shown(
          await services.change(
            storeId,
            (brand) => applyBrandPatch(brand, patch),
            (before, after) => services.record(storeId, brandChanges(before, after)),
          ),
        );
      },
    },
  ]);
}
