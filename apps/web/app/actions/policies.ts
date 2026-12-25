'use server';

/**
 * Web · app/actions/policies.ts
 * Writing the store's legal pages.
 *
 * Revalidates the settings path so the "On your storefront" badge reflects the
 * save — that badge is derived from whether the body is empty, and a stale one
 * would tell a merchant their refund policy is live when it is not.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type { ProductTranslationsDto } from '../../lib/types';

export interface PolicyResult {
  readonly ok: boolean;
  readonly error?: string;
  /** The refusal's catalogue key and values (§4.9.4 / §9.24). */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

/** What a save answers: the policy as it now is, which the next save names. */
export interface PolicySaveResult extends PolicyResult {
  readonly data?: { readonly title: string; readonly body: string; readonly version: number };
  /** Somebody else saved it meanwhile. Nothing of theirs was replaced. */
  readonly conflict?: boolean;
}

export interface PolicyTranslationResult extends PolicyResult {
  readonly data?: ProductTranslationsDto;
  /** Somebody else changed it meanwhile. */
  readonly conflict?: boolean;
  /** The field that was refused. */
  readonly field?: string;
}

export async function savePolicy(
  handle: string,
  kind: string,
  /** `version` is the one the text was written over; 0 when nobody had written it. */
  patch: { version: number; title?: string; body?: string },
): Promise<PolicySaveResult> {
  try {
    const response = await apiFetch<NonNullable<PolicySaveResult['data']>>(`/content/policies/${kind}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    revalidatePath(settingsPaths.policies(handle));
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params, conflict: error.code === 'conflict' };
    }
    return { ok: false, reason: 'cms.save.unreachable' };
  }
}

/**
 * A policy in one of the store's other languages (**B56-004**).
 *
 * Read when the merchant opens the policy rather than for all six on page load:
 * the screen lists every kind whether written or not, and six extra round trips
 * to render a list nobody has expanded is work for nothing.
 *
 * A policy that has not been written refuses — see the service. `reason` and
 * `params` travel so the screen says which one, in the merchant's language.
 */
export async function readPolicyTranslations(
  kind: string,
  locale?: string,
): Promise<PolicyTranslationResult> {
  try {
    const path = `/content/policies/${kind}/translations`;
    const response = await apiFetch<ProductTranslationsDto>(
      locale ? `${path}?locale=${encodeURIComponent(locale)}` : path,
    );
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, error: 'Those translations could not be read.' };
  }
}

export async function savePolicyTranslations(
  handle: string,
  kind: string,
  locale: string,
  values: Record<string, string>,
  revisions?: Record<string, string>,
): Promise<PolicyTranslationResult> {
  try {
    const response = await apiFetch<ProductTranslationsDto>(
      `/content/policies/${kind}/translations`,
      { method: 'PATCH', body: JSON.stringify({ locale, values, revisions }) },
    );
    revalidatePath(settingsPaths.policies(handle));
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params, field: error.pointer, conflict: error.code === 'conflict' };
    }
    return { ok: false, error: 'Those translations could not be saved.' };
  }
}
