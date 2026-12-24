'use server';

/**
 * Web · app/actions/hidden-fields.ts
 * The deleted fields of one kind of record that still hold values, asked
 * again: how many records hold one is only known once the field is gone.
 * Layer: web/actions.
 */

import type { FieldOwner } from '@deservefirst/contracts';

import type { HiddenFieldDto } from '../../components/custom-fields/HiddenFields';
import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

export async function readHiddenFields(owner: FieldOwner): Promise<ContentResult<readonly HiddenFieldDto[]>> {
  try {
    const { data } = await apiFetch<readonly HiddenFieldDto[]>(`/content/hidden-fields/${encodeURIComponent(owner)}`);
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}
