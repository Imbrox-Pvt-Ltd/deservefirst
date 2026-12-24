/**
 * Web · lib/roles.ts
 * The roles of an organisation as the API answers them, and what the role form
 * makes of one.
 * Layer: web/lib.
 */

import { settingsPaths } from '@deservefirst/contracts';

/** The Users section of a store's settings, where roles are found. */
export const usersPath = (handle: string): string => `${settingsPaths.root(handle)}/organization-account`;

export interface RoleRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly string[];
  readonly system: boolean;
  readonly memberCount: number;
  readonly preset?: string | null;
}

export interface RolesOverview {
  readonly roles: readonly RoleRecord[];
  /** What a role here may carry. */
  readonly grantable: readonly { readonly key: string; readonly label: string; readonly description: string }[];
  /** What the reader may add to a role. */
  readonly holding: readonly string[];
}

/** `role` null is a new one; `copyOf` is what a new one starts from. */
export interface RoleView {
  readonly role: RoleRecord | null;
  readonly copyOf: RoleRecord | null;
}

interface Written {
  readonly name: string;
  readonly description: string;
  readonly permissions: readonly string[];
}

/**
 * The form as it opens. A copy holds only what its writer may give and can be
 * shown: the rest would be refused on save, without a box to untick.
 */
export function roleForm({ role, copyOf }: RoleView, overview: RolesOverview, copyName: string): Written {
  if (role) return { name: role.name, description: role.description ?? '', permissions: role.permissions };
  if (!copyOf) return { name: '', description: '', permissions: [] };
  const offered = overview.grantable.map(({ key }) => key);
  return {
    name: copyName,
    description: copyOf.description ?? '',
    permissions: copyOf.permissions.filter((key) => overview.holding.includes(key) && offered.includes(key)),
  };
}

export const sameRole = (a: Written, b: Written): boolean =>
  a.name === b.name &&
  a.description === b.description &&
  [...a.permissions].sort().join() === [...b.permissions].sort().join();

/** `/settings/roles/new`, `/settings/roles/new/{copied}` or `/settings/roles/{id}`; undefined is no such role. */
export function roleAt(path: readonly string[], roles: readonly RoleRecord[]): RoleView | undefined {
  const find = (id: string | undefined) => roles.find((role) => role.id === id) ?? null;
  if (path[0] === 'new') return { role: null, copyOf: find(path[1]) };
  const role = find(path[0]);
  return role ? { role, copyOf: null } : undefined;
}
