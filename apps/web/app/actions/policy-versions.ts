'use server';

/**
 * Web · app/actions/policy-versions.ts
 * The saved versions of a legal page: read them, put one back.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type { SavedRevision } from '../../lib/content-admin';
import type { PolicySaveResult } from './policies';

/** Null when they could not be read: the list is missing then, not the editor. */
export async function readPolicyVersions(kind: string): Promise<readonly SavedRevision[] | null> {
  try {
    return (await apiFetch<SavedRevision[]>(`/content/policies/${encodeURIComponent(kind)}/revisions`)).data;
  } catch {
    return null;
  }
}

export async function restorePolicyVersion(handle: string, kind: string, id: string): Promise<PolicySaveResult> {
  try {
    const { data } = await apiFetch<NonNullable<PolicySaveResult['data']>>(
      `/content/policies/${encodeURIComponent(kind)}/revisions/${encodeURIComponent(id)}/restore`,
      { method: 'POST', body: '{}' },
    );
    revalidatePath(settingsPaths.policies(handle));
    return { ok: true, data };
  } catch (error) {
    if (!(error instanceof ApiError)) return { ok: false, reason: 'cms.save.unreachable' };
    return { ok: false, error: error.message, reason: error.reason, params: error.params, conflict: error.code === 'conflict' };
  }
}
