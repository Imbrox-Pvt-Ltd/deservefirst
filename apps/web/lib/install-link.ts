/**
 * Web · lib/install-link.ts
 * When an app can be installed, and the address that asks a store to do it.
 * Layer: web/lib.
 */

import { storePaths } from '@deservefirst/contracts';

import type { AppDetailDto } from './types';

/** The rule the API applies: a custom app at once, a public one when it is published. */
export const canBeInstalled = (app: Pick<AppDetailDto, 'status' | 'distribution' | 'distributionChosen'>): boolean =>
  app.status === 'published' || (app.status === 'draft' && app.distributionChosen && app.distribution === 'custom');

/** A handle, from a handle or from the address it begins. */
export function storeHandleIn(typed: string): string | null {
  const host = typed.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#:]/, 1)[0] ?? '';
  const handle = host.split('.')[0] ?? '';
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(handle) ? handle : null;
}

export function consentPath(app: Pick<AppDetailDto, 'clientId' | 'redirectUris'>, handle: string): string | null {
  const [redirectUri] = app.redirectUris;
  if (!redirectUri) return null;
  const query = new URLSearchParams({ client_id: app.clientId, redirect_uri: redirectUri });
  return `${storePaths.root(handle)}/oauth/authorize?${query}`;
}
