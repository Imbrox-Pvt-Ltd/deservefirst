'use server';

/**
 * Web · app/actions/roles.ts
 * Writing, changing and deleting the roles of an organisation.
 *
 * A refusal comes back as the API's own reason, so the screen says it in the
 * reader's language.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';
import type { StaffResult } from './staff';

export interface RoleForm {
  readonly name: string;
  readonly description: string;
  readonly permissions: readonly string[];
}

export interface RoleResult extends StaffResult {
  /** The role that was made. */
  readonly id?: string;
}

async function post(path: string, body: unknown): Promise<RoleResult> {
  try {
    const { data } = await apiFetch<{ readonly id?: string }>(`/auth/organization/roles${path}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    // The people's screen names roles too.
    revalidatePath('/', 'layout');
    return { ok: true, id: data?.id };
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
}

export const addRole = async (form: RoleForm) => post('', form);

export const saveRole = async (roleId: string, form: RoleForm) => post(`/${encodeURIComponent(roleId)}`, form);

export const removeRole = async (roleId: string) => post(`/${encodeURIComponent(roleId)}/delete`, {});
