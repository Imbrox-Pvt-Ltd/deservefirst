/**
 * Web · lib/settings-pages.ts
 * The pages inside General and Organization that are no section of their own,
 * and what each of them shows.
 *
 * One value, so that the settings screen carries one prop for all of them.
 * Layer: web/lib (pure).
 */

import {
  isActivityKind, settingsPaths, storePaths, type ActivityEntry, type ActivityKind, type ActivityPage, type StoreBrandDto,
} from '@deservefirst/contracts';

import type { OrganizationEntityDto, OrganizationStoreDto } from '../components/OrganizationDetails';
import type { FieldFormData } from './custom-field-form';

export type SettingsPage =
  | { readonly kind: 'metafields'; readonly shopId: string; readonly fields: FieldFormData; readonly mayDefine: boolean }
  | { readonly kind: 'branding'; readonly brand: StoreBrandDto; readonly mayChooseFiles: boolean }
  | { readonly kind: 'audit'; readonly log: ActivityPage; readonly only: ActivityKind | null; readonly exportFailed: boolean }
  | {
      readonly kind: 'business';
      readonly organizationId: string;
      readonly entity: OrganizationEntityDto;
      /** The stores that trade as it. */
      readonly stores: readonly OrganizationStoreDto[];
      readonly countries: readonly { readonly value: string; readonly label: string }[];
      readonly mayChange: boolean;
    };

/** The pages inside General, as the address names them. */
export const GENERAL_PAGES = ['metafields', 'branding', 'audit'] as const;
export type GeneralPage = (typeof GENERAL_PAGES)[number];
export const isGeneralPage = (value: unknown): value is GeneralPage =>
  (GENERAL_PAGES as readonly unknown[]).includes(value);

/** The word before the id in `organization-details/business-details/{id}`. */
export const BUSINESS_DETAILS = 'business-details';

type Query = Readonly<Record<string, string | readonly string[] | undefined>>;
const one = (value: Query[string]): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/** What the address asks of the log. A kind nobody knows is no filter. */
export function askedOfLog(query: Query): { readonly only: ActivityKind | null; readonly path: string } {
  const kind = one(query.kind);
  const only = isActivityKind(kind) ? kind : null;
  const asked = new URLSearchParams({
    ...(only ? { kind: only } : {}),
    ...(one(query.before) ? { before: one(query.before)! } : one(query.after) ? { after: one(query.after)! } : {}),
  }).toString();
  return { only, path: `/platform/activity${asked ? `?${asked}` : ''}` };
}

export function logAddress(
  handle: string,
  { only = null, before, after }: { readonly only?: ActivityKind | null; readonly before?: string; readonly after?: string },
): string {
  const query = new URLSearchParams({
    ...(only ? { kind: only } : {}), ...(before ? { before } : {}), ...(after ? { after } : {}),
  }).toString();
  return `${settingsPaths.activityLog(handle)}${query ? `?${query}` : ''}`;
}

/** The log as a file, of one kind of record or all of them. */
export const logFileAddress = (handle: string, only: ActivityKind | null): string =>
  `${storePaths.root(handle)}/activity/export${only ? `?kind=${only}` : ''}`;

/** The screen of the record a line is about. Null for one without a screen, and for one that is deleted. */
export function activityHref(handle: string, { kind, id, exists }: ActivityEntry['resource']): string | null {
  if (!exists) return null;
  switch (kind) {
    case 'Page':
      return storePaths.page(handle, id);
    case 'BlogPost':
      return storePaths.article(handle, id);
    case 'Product':
      return storePaths.product(handle, id);
    case 'Collection':
      return storePaths.collection(handle, id);
    case 'Customer':
      return storePaths.customer(handle, id);
    case 'Company':
      return storePaths.company(handle, id);
    case 'PurchaseOrder':
      return storePaths.purchaseOrder(handle, id);
    case 'Transfer':
      return storePaths.transfer(handle, id);
    case 'Request':
      return storePaths.request(handle, id);
    case 'Store':
      return settingsPaths.general(handle);
    default:
      return null;
  }
}
