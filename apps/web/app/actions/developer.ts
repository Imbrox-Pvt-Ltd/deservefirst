'use server';

/**
 * Web · app/actions/developer.ts
 * What a builder changes on the Dev Dashboard: an app's versions, its secret,
 * how merchants get it, and a client's store they ask for.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { developerPaths } from '@deservefirst/contracts';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

async function write<T>(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: Readonly<Record<string, unknown>> | null,
  shownAt: string,
): Promise<ContentResult<T>> {
  try {
    const { data } = await apiFetch<T>(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
    revalidatePath(shownAt, 'layout');
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

const at = (...parts: readonly string[]) => parts.map((part) => `/${encodeURIComponent(part)}`).join('');
const app = (orgId: string, appId: string) => at('partners', orgId, 'apps', appId);

export interface VersionFields {
  readonly appName: string;
  readonly name: string;
  readonly message: string;
  readonly scopes: readonly string[];
  readonly webhookApiVersion: string;
  readonly appUrl: string | null;
  readonly redirectUris: readonly string[];
}

/** A new draft, or the draft there is with other words. */
export async function saveVersion(
  orgId: string, appId: string, versionId: string | null, fields: VersionFields,
): Promise<ContentResult<{ readonly id: string }>> {
  return write(
    versionId ? at('partners', orgId, 'versions', versionId) : `${app(orgId, appId)}/versions`,
    versionId ? 'PATCH' : 'POST', { ...fields }, developerPaths.app(orgId, appId),
  );
}

export async function releaseAppVersion(
  orgId: string, appId: string, versionId: string,
): Promise<ContentResult<{ readonly id: string }>> {
  return write(`${at('partners', orgId, 'versions', versionId)}/release`, 'POST', null, developerPaths.app(orgId, appId));
}

/** The new secret comes back here and nowhere else. */
export async function replaceAppSecret(
  orgId: string, appId: string, version: number,
): Promise<ContentResult<{ readonly clientSecret: string }>> {
  return write(`${app(orgId, appId)}/secret`, 'POST', { version }, developerPaths.app(orgId, appId));
}

export async function chooseDistribution(
  orgId: string, appId: string, method: 'public' | 'custom', version: number,
): Promise<ContentResult<unknown>> {
  return write(`${app(orgId, appId)}/distribution`, 'POST', { method, version }, developerPaths.app(orgId, appId));
}

export async function publishApp(orgId: string, appId: string, version: number): Promise<ContentResult<unknown>> {
  return write(app(orgId, appId), 'PATCH', { status: 'published', version }, developerPaths.app(orgId, appId));
}

/** Asks a store. It opens nothing: somebody there has to say yes. */
export async function askForStore(
  orgId: string, storeHandle: string, permissions: readonly string[],
): Promise<ContentResult<unknown>> {
  return write(
    `${at('partners', orgId)}/stores`, 'POST', { storeHandle, accessLevel: 'limited', permissions }, developerPaths.stores(orgId),
  );
}

/** Takes the question back, or gives up what the store allowed. */
export async function leaveClientStore(orgId: string, storeId: string): Promise<ContentResult<unknown>> {
  return write(`${at('partners', orgId, 'stores', storeId)}/access`, 'DELETE', null, developerPaths.stores(orgId));
}
