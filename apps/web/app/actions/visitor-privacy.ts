'use server';

/**
 * Web · app/actions/visitor-privacy.ts
 * Saving the cookie banner, the opt-out page and the custom pixels.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';
import type { BannerDto, OptOutDto, PixelDto, PrivacyDto } from '../../lib/visitor-settings';

async function send<T>(path: string, method: string, body: unknown, screen: string): Promise<ContentResult<T>> {
  try {
    const { data } = await apiFetch<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    revalidatePath(screen, 'layout');
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        ok: false,
        error: error.message,
        reason: error.reason,
        params: error.params,
        field: error.pointer,
        conflict: error.reason?.endsWith('.changed') ?? false,
      };
    }
    return { ok: false, reason: 'cms.save.unreachable' };
  }
}

export async function savePrivacy(
  handle: string,
  part: { readonly banner: BannerDto } | { readonly optOut: OptOutDto },
  /** The version the screen was drawn from; a newer one is not overwritten. */
  expectedVersion: number,
): Promise<ContentResult<Omit<PrivacyDto, 'known'>>> {
  return send('/storefront/privacy', 'PUT', { ...part, expectedVersion }, settingsPaths.privacy(handle));
}

export async function addPixel(handle: string, name: string): Promise<ContentResult<PixelDto>> {
  return send('/storefront/pixels', 'POST', { name }, settingsPaths.customerEvents(handle));
}

export async function savePixel(
  handle: string,
  id: string,
  change: Partial<Omit<PixelDto, 'id' | 'version'>>,
  expectedVersion: number,
): Promise<ContentResult<PixelDto>> {
  return send(`/storefront/pixels/${encodeURIComponent(id)}`, 'PUT', { ...change, expectedVersion }, settingsPaths.customerEvents(handle));
}

export async function deletePixel(handle: string, id: string): Promise<ContentResult<{ ok: boolean }>> {
  return send(`/storefront/pixels/${encodeURIComponent(id)}`, 'DELETE', undefined, settingsPaths.customerEvents(handle));
}
