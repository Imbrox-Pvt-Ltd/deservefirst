'use server';

/**
 * Web · app/actions/menus.ts
 * Creating, saving and deleting a menu, and finding what an item can link to.
 *
 * A refusal travels as its catalogue key and values, so the editor says it in
 * the merchant's language.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { storePaths } from '@deservefirst/contracts';

import { ApiError, apiFetch } from '../../lib/api';
import { UnreachableError } from '../../lib/unreachable';
import type { MenuDetailDto, MenuDto, MenuItemDto, MenuLinkTargetDto } from '../../lib/types';

export interface MenuInput {
  readonly title: string;
  readonly handle: string;
  readonly items: readonly MenuItemDto[];
}

interface Refused {
  readonly ok: false;
  readonly error: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export type MenuResult<T> = { readonly ok: true; readonly data: T } | Refused;

function refused(error: unknown): Refused {
  if (error instanceof ApiError) {
    if (error.reason) return { ok: false, error: error.reason, params: error.params };
    if (error.code === 'conflict') return { ok: false, error: 'menu.error.stale' };
    return { ok: false, error: error.message };
  }
  return { ok: false, error: error instanceof UnreachableError ? error.reason : 'error.unknown' };
}

/** Saves, or creates when there is no id yet; answers with the menu as stored. */
export async function storeMenu(
  handle: string,
  existing: { readonly id: string; readonly version: number } | null,
  input: MenuInput,
): Promise<MenuResult<MenuDetailDto>> {
  try {
    const saved = existing
      ? await apiFetch<MenuDto>(`/content/menus/${existing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ version: existing.version, ...input }),
        })
      : await apiFetch<MenuDto>('/content/menus', {
          method: 'POST',
          body: JSON.stringify(input),
        });
    const detail = await apiFetch<MenuDetailDto>(`/content/menus/${saved.data.id}/detail`);
    revalidatePath(storePaths.menus(handle));
    revalidatePath(storePaths.menu(handle, saved.data.id));
    return { ok: true, data: detail.data };
  } catch (error) {
    return refused(error);
  }
}

export async function deleteMenu(handle: string, id: string): Promise<MenuResult<null>> {
  try {
    await apiFetch(`/content/menus/${id}`, { method: 'DELETE' });
    revalidatePath(storePaths.menus(handle));
    return { ok: true, data: null };
  } catch (error) {
    return refused(error);
  }
}

export async function findMenuTargets(
  term: string,
  type?: MenuLinkTargetDto['type'],
): Promise<MenuResult<readonly MenuLinkTargetDto[]>> {
  try {
    const found = await apiFetch<readonly MenuLinkTargetDto[]>(
      `/content/menu_link_targets?${new URLSearchParams({ q: term, ...(type ? { type } : {}) }).toString()}`,
    );
    return { ok: true, data: found.data };
  } catch (error) {
    return refused(error);
  }
}

/** The kinds of record this store can link to; one whose module is off is not among them. */
export async function menuLinkKinds(): Promise<MenuResult<readonly MenuLinkTargetDto['type'][]>> {
  try {
    const { data } = await apiFetch<readonly MenuLinkTargetDto['type'][]>('/content/menu_link_kinds');
    return { ok: true, data };
  } catch (error) {
    return refused(error);
  }
}
