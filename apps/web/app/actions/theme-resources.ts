'use server';

/**
 * Web · app/actions/theme-resources.ts
 * Finding the record a theme setting should point at.
 *
 * A read behind a server action rather than a client fetch, for the same reason
 * every other call here is: `apiFetch` forwards the session cookie server-side,
 * and the browser has no way to reach the API as the signed-in merchant.
 * Layer: web/actions.
 */

import { apiFetch } from '../../lib/api';

export interface ResourceMatch {
  /** What it is called now, when the setting still names it by an older handle. */
  readonly now?: string;
  readonly handle: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly published: boolean;
}

/** Where to look, for what is only unique inside something else. */
export interface PickFrom {
  /** The content type whose entries or fields are meant, by its key. */
  readonly of?: string;
  /** `article`, `page` or `blog`: the custom fields of those records instead. */
  readonly record?: string;
  /** Only fields this kind of setting can show. */
  readonly fits?: string;
  /** Only fields of these kinds. */
  readonly kinds?: readonly string[];
  /** Only fields whose entries are of this content type. */
  readonly entryType?: string;
}

const asked = (type: string, from: PickFrom): Record<string, string> => ({
  type,
  ...Object.fromEntries(
    Object.entries(from).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)]])),
  ),
});

export interface ResourceSearchResult {
  readonly ok: boolean;
  readonly matches: readonly ResourceMatch[];
  readonly error?: string;
}

export async function searchThemeResources(
  type: string,
  term: string,
  from: PickFrom = {},
): Promise<ResourceSearchResult> {
  const search = new URLSearchParams({ ...asked(type, from), q: term });

  try {
    const response = await apiFetch<{ matches: ResourceMatch[] }>(
      `/storefront/editor/resources?${search.toString()}`,
    );
    return { ok: true, matches: response.data.matches };
  } catch (error) {
    /**
     * An empty list rather than a thrown error.
     *
     * This runs while somebody is typing. A failed lookup should leave the
     * picker saying it found nothing and the field still editable, not replace
     * the settings panel with an error — the merchant can always type the
     * handle, which is what they had to do before this existed.
     */
    return {
      ok: false,
      matches: [],
      error: error instanceof Error ? error.message : 'Could not search.',
    };
  }
}

/**
 * The records a list setting already names.
 *
 * One call for the whole list, so a featured-products row of six draws in one
 * round trip rather than six. The order asked for is the order returned — a
 * list setting's order is the order it renders in.
 */
export async function resolveThemeResources(
  type: string,
  handles: readonly string[],
  from: PickFrom = {},
): Promise<ResourceSearchResult> {
  if (handles.length === 0) return { ok: true, matches: [] };

  const search = new URLSearchParams({ ...asked(type, from), handles: handles.join(',') });

  try {
    const response = await apiFetch<{ matches: ResourceMatch[] }>(
      `/storefront/editor/resources?${search.toString()}`,
    );
    return { ok: true, matches: response.data.matches };
  } catch (error) {
    return {
      ok: false,
      matches: [],
      error: error instanceof Error ? error.message : 'Could not load the chosen records.',
    };
  }
}
