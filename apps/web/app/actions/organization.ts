'use server';

/**
 * Web · app/actions/organization.ts
 * Renaming the organisation.
 *
 * The version travels with the name: two people editing the same organisation
 * is rare and losing one of their edits silently is not something a rename
 * screen should be capable of.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface OrganizationResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly conflict?: boolean;
}

export async function renameOrganization(
  orgId: string,
  name: string,
  version: number,
): Promise<OrganizationResult> {
  try {
    await apiFetch('/auth/organization', {
      method: 'PATCH',
      body: JSON.stringify({ name, version }),
    });
    revalidatePath(`/organization/${orgId}/settings/organization-details`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, conflict: error.code === 'conflict' };
    }
    return { ok: false, error: 'Could not rename this organisation.' };
  }
}

export async function createRole(
  orgId: string,
  input: { name: string; description?: string; permissions: readonly string[] },
): Promise<OrganizationResult> {
  try {
    await apiFetch('/auth/organization/roles', { method: 'POST', body: JSON.stringify(input) });
    revalidatePath(`/organization/${orgId}/settings/organization-details`);
    return { ok: true };
  } catch (error) {
    // The API's own sentence: it already says which permission you lack.
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not create that role.' };
  }
}

export async function updateRole(
  orgId: string,
  roleId: string,
  input: { name: string; description?: string; permissions: readonly string[] },
): Promise<OrganizationResult> {
  try {
    await apiFetch(`/auth/organization/roles/${roleId}`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath(`/organization/${orgId}/settings/organization-details`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not save that role.' };
  }
}

export async function deleteRole(orgId: string, roleId: string): Promise<OrganizationResult> {
  try {
    await apiFetch(`/auth/organization/roles/${roleId}/delete`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    revalidatePath(`/organization/${orgId}/settings/organization-details`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not delete that role.' };
  }
}

/**
 * The legal companies an organisation trades as.
 *
 * Archiving rather than deleting, because an entity that invoiced a customer
 * last year has to keep existing for that invoice to mean anything.
 */
export async function addBusinessEntity(
  orgId: string,
  input: { name: string; countryCode: string; companyType?: string; taxRegistrationId?: string },
): Promise<OrganizationResult> {
  try {
    await apiFetch('/auth/organization/entities', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath(`/organization/${orgId}/settings/organization-details`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not add that company.' };
  }
}

export async function setBusinessEntityArchived(
  orgId: string,
  entityId: string,
  archived: boolean,
): Promise<OrganizationResult> {
  try {
    await apiFetch(`/auth/organization/entities/${entityId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archived }),
    });
    revalidatePath(`/organization/${orgId}/settings/organization-details`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not change that company.' };
  }
}
