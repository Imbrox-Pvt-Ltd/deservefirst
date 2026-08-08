/**
 * Auth · domain/system-roles.ts
 * What a platform-managed role should hold, given everything installed.
 *
 * A role's permissions are a stored list, written once when the role was
 * created. That is fine until a module is installed — and then every role that
 * already existed is missing the permissions the new module declared, forever,
 * because nothing goes back. The store owner of a shop created last year
 * literally cannot open a feature shipped today.
 *
 * `StoreProvisioningService` already fixed the forward half by reading the
 * registry when it mints a role. This is the backward half: reconciling the
 * roles that were minted before. Between them, "install a module and it works"
 * is true for stores that do not exist yet AND for the ones that do — which is
 * what §4.6 promises and what a per-install patch to seed data never delivers.
 *
 * Only SYSTEM roles. A merchant who edited "Staff" to remove refunds meant it,
 * and a platform that quietly granted it back on the next deploy would be
 * overriding a decision about who can move money.
 * Layer: domain (pure).
 */

export interface RoleSnapshot {
  readonly id: string;
  readonly name: string;
  /** `store`, `organization`, `platform` — decides which permissions apply. */
  readonly category: string | null;
  /** Platform-managed. A merchant's own role is never touched. */
  readonly system: boolean;
  readonly permissions: readonly string[];
}

export interface DeclaredPermission {
  readonly key: string;
  readonly categories: readonly string[];
}

export interface RoleReconciliation {
  readonly roleId: string;
  readonly roleName: string;
  /** Only the keys being added; nothing is ever taken away. See below. */
  readonly added: readonly string[];
  readonly permissions: readonly string[];
}

/**
 * What is missing from each system role, and what its list should become.
 *
 * Additive on purpose. Computing the set fresh and replacing would be tidier
 * and would silently revoke anything granted by a path this function does not
 * know about — a migration, an operator, a future module that grants across
 * categories. Removing a permission is a decision with consequences; adding one
 * a module just declared is the platform keeping its own promise. So this only
 * ever grows a list, and anything that needs to revoke has to say so somewhere
 * that a person reads.
 */
export function reconcileSystemRoles(
  roles: readonly RoleSnapshot[],
  declared: readonly DeclaredPermission[],
): readonly RoleReconciliation[] {
  const out: RoleReconciliation[] = [];

  for (const role of roles) {
    if (!role.system) continue;
    if (!role.category) continue;

    const held = new Set(role.permissions);
    const shouldHold = declared
      .filter((permission) => permission.categories.includes(role.category as string))
      .map((permission) => permission.key);

    const added = shouldHold.filter((key) => !held.has(key)).sort();
    if (added.length === 0) continue;

    out.push({
      roleId: role.id,
      roleName: role.name,
      added,
      permissions: [...role.permissions, ...added],
    });
  }

  return out;
}
