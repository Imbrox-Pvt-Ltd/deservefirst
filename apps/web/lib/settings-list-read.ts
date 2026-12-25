/**
 * Web · lib/settings-list-read.ts
 * What the list of settings says, for a screen that is not the settings page.
 *
 * Only what the list shows. What did not answer is left out, and the screen
 * beside it opens all the same: whether somebody may see that is asked there.
 * Layer: web/lib (server).
 */

import { storeAddress } from '@deservefirst/config';
import { availableModuleIds, closedSettings } from '@deservefirst/contracts';

import { apiFetch } from './api';
import { readModuleAccess } from './module-access';
import { availableSettings, hiddenSettingsSections } from './settings-sections';
import { currentSession } from './stores';
import type { SettingDto, StoreProfileDto } from './types';

export async function readSettingsList(handle: string) {
  const session = await currentSession();
  const store = session?.stores.find((entry) => entry.handle === handle);
  if (!session || !store || session.storeId !== store.id) return null;
  const read = <T,>(path: string) => apiFetch<T>(path).then(({ data }) => data, () => null);
  const [profile, access, declared, organization] = await Promise.all([
    read<StoreProfileDto>('/auth/store-profile'),
    readModuleAccess().catch(() => null),
    read<SettingDto[]>('/platform/settings'),
    read<{ id: string }>('/auth/organization'),
  ]);
  const available = availableModuleIds(access ?? []);
  return {
    storeName: profile?.name ?? store.name,
    organizationName: profile?.organizationName ?? '',
    organizationId: organization?.id ?? null,
    storeCount: session.stores.length,
    storeDomain: storeAddress(handle, process.env) ?? undefined,
    hiddenSections: [
      ...closedSettings(session.permissions),
      ...hiddenSettingsSections(availableSettings(declared ?? [], available), available, organization?.id ?? null),
    ],
  };
}
