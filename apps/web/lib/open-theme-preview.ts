/**
 * Web · lib/open-theme-preview.ts
 * Opens the store with one of its themes, in a tab of its own.
 * Layer: web/lib.
 */

import { themePreviewLink, type ThemeResult } from '../app/actions/theme-library';

/** Null once it is open; otherwise what the server said. */
export async function openThemePreview(themeId: string): Promise<ThemeResult | null> {
  // Opened before the request: a window opened after one is blocked as a pop-up.
  const tab = window.open('', '_blank');
  const result = await themePreviewLink(themeId).catch((): ThemeResult<{ url: string }> => ({ ok: false, code: 'unreachable' }));
  if (result.ok && result.data && tab) {
    tab.opener = null;
    tab.location.href = result.data.url;
    return null;
  }
  tab?.close();
  return result.ok ? null : result;
}
