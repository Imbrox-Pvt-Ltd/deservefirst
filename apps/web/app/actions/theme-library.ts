'use server';

/**
 * Web · app/actions/theme-library.ts
 * Keeping themes, creating templates, and saving what the editor changed.
 *
 * Every refusal comes back with the API's code, so the screen can say it in
 * the merchant's language; the API's own sentence is the fallback.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import { currentSession } from '../../lib/stores';
import type { SectionSchemaSummary, EditorSection } from '../../components/theme-editor/types';

export interface ThemeResult<T = unknown> {
  readonly ok: boolean;
  readonly data?: T;
  readonly code?: string;
  readonly error?: string;
  readonly problems?: readonly { readonly detail: string; readonly pointer?: string }[];
}

async function attempt<T>(work: () => Promise<{ data: T }>): Promise<ThemeResult<T>> {
  try {
    return { ok: true, data: (await work()).data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, code: error.code, error: error.message, problems: error.problems };
    }
    return { ok: false, code: 'unreachable' };
  }
}

const themePath = (themeId: string) => `/storefront/editor/themes/${encodeURIComponent(themeId)}`;

export async function renameTheme(handle: string, themeId: string, name: string): Promise<ThemeResult> {
  const result = await attempt(() =>
    apiFetch<unknown>(themePath(themeId), { method: 'PATCH', body: JSON.stringify({ name }) }),
  );
  if (result.ok) revalidatePath(`/store/${handle}/themes`);
  return result;
}

export async function duplicateTheme(handle: string, themeId: string, name: string): Promise<ThemeResult> {
  const result = await attempt(() =>
    apiFetch<unknown>(`${themePath(themeId)}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  );
  if (result.ok) revalidatePath(`/store/${handle}/themes`);
  return result;
}

export async function deleteTheme(handle: string, themeId: string): Promise<ThemeResult> {
  const result = await attempt(() => apiFetch<unknown>(themePath(themeId), { method: 'DELETE' }));
  if (result.ok) revalidatePath(`/store/${handle}/themes`);
  return result;
}

export async function publishThemeLive(handle: string, themeId: string): Promise<ThemeResult> {
  const result = await attempt(() =>
    apiFetch<unknown>('/storefront/editor/publish', {
      method: 'POST',
      body: JSON.stringify({ themeId }),
    }),
  );
  if (result.ok) revalidatePath(`/store/${handle}/themes`);
  return result;
}

export async function downloadTheme(
  themeId: string,
): Promise<ThemeResult<{ filename: string; archiveBase64: string }>> {
  return attempt(() => apiFetch<{ filename: string; archiveBase64: string }>(`${themePath(themeId)}/archive`));
}

/** A fresh link each time, because each one expires. */
export async function themePreviewLink(themeId: string): Promise<ThemeResult<{ url: string }>> {
  return attempt(() => apiFetch<{ url: string }>(`${themePath(themeId)}/preview`));
}

export async function saveTheme(themeId: string): Promise<ThemeResult<{ documentVersion: number }>> {
  return attempt(() =>
    apiFetch<{ documentVersion: number }>('/storefront/editor/save', {
      method: 'POST',
      body: JSON.stringify({ themeId }),
    }),
  );
}

export async function createThemeTemplate(
  themeId: string,
  input: { readonly type: string; readonly name: string; readonly basedOn: string },
): Promise<ThemeResult<{ templatePath: string }>> {
  return attempt(() =>
    apiFetch<{ templatePath: string }>('/storefront/editor/templates', {
      method: 'POST',
      body: JSON.stringify({ themeId, ...input }),
    }),
  );
}

/**
 * One change to one file of the theme.
 *
 * Beside `applyThemeEdit` because this one asks for the schemas back in the
 * reader's language: a section that was just added has a form to draw.
 */
export async function editThemeDocument(
  themeId: string,
  templatePath: string,
  action: Readonly<Record<string, unknown>>,
  expectedVersion: number,
): Promise<
  ThemeResult<{
    readonly sections: readonly EditorSection[];
    readonly version: number;
    readonly schemas: Readonly<Record<string, SectionSchemaSummary>>;
  }>
> {
  const session = await currentSession().catch(() => null);
  return attempt(() =>
    apiFetch('/storefront/editor/edit', {
      method: 'POST',
      body: JSON.stringify({
        themeId,
        templatePath,
        action,
        expectedVersion,
        locale: session?.locale ?? 'en',
      }),
    }),
  );
}
