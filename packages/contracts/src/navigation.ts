/**
 * Contracts · navigation.ts
 * The admin shell's navigation model. Core sections are fixed; module sections
 * are contributed from manifests, so enabling a module makes its nav entry
 * appear and disabling it makes the entry and its routes vanish (§8.2). One
 * toggle, no clutter.
 * **Why this is in contracts and not in the design system (B82-013).** It was
 * in `packages/ui`, and the API could not read it — not because a rule forbade
 * it, but because `@deservefirst/ui` has one entry point that re-exports ~25
 * React modules and lists `react` as a peerDependency the API does not install.
 * So `GET /platform/navigation` could answer for every entry a MODULE
 * contributes and for none of the twelve core rows a merchant looks at most.
 *
 * Nothing had to change to move it: this file has never imported React, and its
 * only import was the URL grammar, which was already here. Two consumers were
 * already reaching around the package by file path — the platform CLI's smoke
 * walk and a fitness rule both `require`d `packages/ui/dist/navigation.js` —
 * which is the clearest sign there was no supported way to ask.
 *
 * `packages/ui/src/navigation.ts` re-exports this file, so every existing
 * import keeps working untouched.
 * Layer: contracts (pure data; no React, no I/O).
 */

import { movedAddress } from './moved-paths';
import { developerPaths, partnerPaths, storePaths } from './urls';

export interface NavItem {
  readonly id: string;
  /** The English words: a fallback, and what a reader of this file sees. */
  readonly label: string;
  /**
   * The catalogue key a shell translates at the render edge (**B70-004**).
   *
   * This file is pure data with no React and no translator, which is exactly
   * why the words could not be translated where they are written — so they
   * were not translated at all, and a French merchant read a French page
   * inside an English rail. The key travels with the entry; `AdminFrame`,
   * `PartnerFrame` and `SettingsScreen` resolve it.
   *
   * Optional so a module contributing an entry from before this existed still
   * renders its English rather than a raw key on somebody's navigation.
   */
  readonly labelKey?: string;
  readonly path: string;
  readonly permission: string;
  /** Named from the reference admin's icon set; the shell maps it to a glyph. */
  readonly icon?: string;
  /**
   * Where this sits in a rail its owners share.
   *
   * The store rail is one core list with modules merged into it, so order comes
   * from the core list and this is unused there. The partner rail has no such
   * list — the skeleton and every contributing module are peers — so the only
   * thing that can decide the order is a number they all state.
   */
  readonly position?: number;
  /**
   * True when the reference admin shows this section but no module in this
   * install provides it. The entry still renders — the information architecture
   * is the reference product's, and hiding half of it would misrepresent the
   * shape of the admin — but it resolves to an honest "not in this install"
   * screen rather than a dead link.
   */
  readonly unavailable?: boolean;
  /**
   * The modules that provide this screen; any one of them is enough. A store
   * with none of them is not shown the row. Absent means the platform itself.
   */
  readonly modules?: readonly string[];
  /** Other addresses this row stands for: screens reached from its own page. */
  readonly alsoAt?: readonly string[];
  /**
   * A heading with no screen of its own. It opens its first row, and goes when
   * it has none.
   */
  readonly container?: boolean;
  readonly children?: readonly Omit<NavItem, 'children'>[];
}

export interface NavSection {
  /**
   * `sales-channels` and `apps` are the store admin's; `admin` is the partner
   * and developer shells', drawn at the foot of the rail: the organization
   * itself, apart from the work done through it.
   */
  readonly id: 'primary' | 'sales-channels' | 'apps' | 'admin';
  readonly label: string | null;
  /** As `NavItem.labelKey` — a section heading is a label a shell prints too. */
  readonly labelKey?: string;
  readonly items: readonly NavItem[];
}

/** Marks a reference section that no module in this install provides yet. */
const soon = <T extends { id: string }>(item: T): T & { unavailable: true } => ({
  ...item,
  unavailable: true,
});

/**
 * The reference admin's information architecture: every primary section, in the
 * captured order, with the sub-items that appear beneath the open one.
 *
 * This is the *shape* of the admin, not a claim about what is built. Sections a
 * module provides are taken over by that module through `composeNavigation`;
 * the rest stay marked `unavailable` and resolve to a placeholder. Declaring the
 * whole structure and letting modules claim their part is what keeps the menu
 * stable as modules land — the alternative, growing the menu one entry at a
 * time, means the navigation is a different shape in every install.
 */
export function coreNavigation(handle: string): NavSection[] {
  return [
    {
      id: 'primary',
      label: null,
      items: [
        { id: 'home', label: 'Home', labelKey: 'nav.store.home', path: storePaths.root(handle), permission: 'store.read', icon: 'home', position: 0 },
        {
          id: 'orders', modules: ['orders'],
          label: 'Orders',
          labelKey: 'nav.store.orders',
          path: storePaths.orders(handle),
          permission: 'orders.read', position: 10,
          icon: 'orders',
          children: [
            soon({ id: 'drafts', modules: ['orders'], label: 'Drafts', labelKey: 'nav.store.drafts', path: storePaths.draftOrders(handle), permission: 'orders.read' }),
          ],
        },
        {
          id: 'products', modules: ['catalog'],
          label: 'Products',
          labelKey: 'nav.store.products',
          path: storePaths.products(handle),
          permission: 'catalog.read', position: 20,
          icon: 'products',
          children: [
            { id: 'collections', modules: ['catalog'], label: 'Collections', labelKey: 'nav.store.collections', path: storePaths.collections(handle), permission: 'catalog.read' },
            { id: 'inventory', modules: ['inventory'], label: 'Inventory', labelKey: 'nav.store.inventory', path: storePaths.inventory(handle), permission: 'inventory.read' },
            {
              id: 'purchase-orders', modules: ['inventory'],
              label: 'Purchase orders',
              labelKey: 'nav.store.purchaseOrders',
              path: storePaths.purchaseOrders(handle),
              permission: 'inventory.read',
            },
            { id: 'transfers', modules: ['inventory'], label: 'Transfers', labelKey: 'nav.store.transfers', path: storePaths.transfers(handle), permission: 'inventory.read' },
            /**
             * Where an agency's catalogue arrives.
             *
             * Under Products because what lands IS products — a merchant asking
             * "where did these come from" is already in their catalogue. Not a
             * reference row: this one resolves to a real screen.
             */
            {
              id: 'partner-catalogs', modules: ['catalogs'],
              label: 'Partner catalogs',
              labelKey: 'nav.store.partnerCatalogs',
              path: storePaths.partnerCatalogs(handle),
              permission: 'catalog.read',
            },
            soon({ id: 'gift-cards', modules: ['gift-cards'], label: 'Gift cards', labelKey: 'nav.store.giftCards', path: storePaths.giftCards(handle), permission: 'catalog.read' }),
          ],
        },
        {
          id: 'customers', modules: ['customers'],
          label: 'Customers',
          labelKey: 'nav.store.customers',
          path: storePaths.customers(handle),
          permission: 'customers.read', position: 30,
          icon: 'customers',
          children: [
            {
              id: 'segments', modules: ['customers'],
              label: 'Segments',
              labelKey: 'nav.store.segments',
              path: storePaths.customerSegments(handle),
              permission: 'customers.read',
            },
            { id: 'companies', modules: ['customers'], label: 'Companies', labelKey: 'nav.store.companies', path: storePaths.companies(handle), permission: 'customers.read' },
          ],
        },
        { id: 'growth', modules: ['catalog', 'customers', 'inventory', 'orders'], label: 'Growth', labelKey: 'nav.store.growth', path: storePaths.growth(handle), permission: 'analytics.read', icon: 'growth', position: 35 },
        soon({
          id: 'discounts', modules: ['discounts'],
          label: 'Discounts',
          labelKey: 'nav.store.discounts',
          path: storePaths.discounts(handle),
          permission: 'store.read', position: 38,
          icon: 'discounts',
        }),
        {
          // The four rows of the reference, in its order. Pages is not one of
          // them: it belongs to the Online Store channel, below.
          id: 'content',
          label: 'Content',
          labelKey: 'nav.store.content',
          path: storePaths.metaobjects(handle),
          permission: 'content.read', position: 40,
          icon: 'content',
          container: true,
          children: [
            { id: 'metaobjects', modules: ['content'], label: 'Metaobjects', labelKey: 'nav.store.metaobjects', path: storePaths.metaobjects(handle), permission: 'content.read' },
            soon({ id: 'files', modules: ['files'], label: 'Files', labelKey: 'nav.store.files', path: storePaths.files(handle), permission: 'content.read' }),
            // Redirects are opened from the Menus page.
            { id: 'menus', modules: ['content'], label: 'Menus', labelKey: 'nav.store.menus', path: storePaths.menus(handle), alsoAt: [storePaths.redirects(handle)], permission: 'content.read' },
            // "Manage blogs" and "Manage comments" are buttons on this page.
            {
              id: 'blog-posts',
              modules: ['content'],
              label: 'Blog posts',
              labelKey: 'nav.store.blogPosts',
              path: storePaths.articles(handle),
              alsoAt: [storePaths.blogs(handle), storePaths.comments(handle)],
              permission: 'content.read',
            },
            // Ours: the reference only emails what visitors send, and has no row for it.
            { id: 'messages', modules: ['storefront'], label: 'Messages', labelKey: 'nav.store.messages', path: `/store/${handle}/messages`, permission: 'store.messages.read' },
          ],
        },
        soon({ id: 'markets', label: 'Markets', labelKey: 'nav.store.markets', path: storePaths.markets(handle), permission: 'store.read', icon: 'markets', position: 45 }),
        /**
         * Present but not built, like Markets beside it.
         *
         * The rail shows the product's whole information architecture (§8.2), so
         * a merchant looking for where money reporting will live finds the
         * answer rather than an absence they have to ask about.
         */
        soon({ id: 'finance', label: 'Finance', labelKey: 'nav.store.finance', path: storePaths.finance(handle), permission: 'store.read', icon: 'finance', position: 47 }),
        {
          id: 'analytics', modules: ['catalog', 'customers', 'inventory', 'orders'],
          label: 'Analytics',
          labelKey: 'nav.store.analytics',
          path: storePaths.analytics(handle),
          permission: 'analytics.read', position: 50,
          icon: 'analytics',
        },
      ],
    },
    {
      id: 'sales-channels',
      label: 'Sales channels',
      labelKey: 'nav.section.salesChannels',
      items: [
        {
          id: 'online-store',
          label: 'Online Store',
          labelKey: 'nav.store.onlineStore',
          path: storePaths.themes(handle),
          permission: 'store.themes.read', position: 10,
          icon: 'online-store',
          container: true,
          children: [
            { id: 'themes', modules: ['storefront'], label: 'Themes', labelKey: 'nav.store.themes', path: storePaths.themes(handle), permission: 'store.themes.read' },
            { id: 'pages', modules: ['content'], label: 'Pages', labelKey: 'nav.store.pages', path: storePaths.pages(handle), permission: 'content.read' },
            // Claimed by the storefront module when it has the screen.
            soon({ id: 'online-store-preferences', modules: ['storefront'], label: 'Preferences', labelKey: 'nav.store.onlineStorePreferences', path: storePaths.preferences(handle), permission: 'store.read' }),
          ],
        },
        soon({ id: 'agentic', label: 'Agentic', labelKey: 'nav.store.agentic', path: storePaths.agentic(handle), permission: 'store.read', icon: 'agentic', position: 20 }),
      ],
    },
    { id: 'apps', label: 'Apps', labelKey: 'nav.section.apps', items: [] },
  ];
}

/** A nav entry contributed by a module, and where it belongs. */
export interface ContributedNavItem {
  readonly section: NavSection['id'];
  readonly item: NavItem;
  readonly position: number;
  /** Nests the entry under a core item — see NavigationDeclaration.parentId. */
  readonly parentId?: string;
  /** The module that contributed it. */
  readonly moduleId?: string;
}

/**
 * Merges module-contributed items into the reference sections. A module never
 * edits this file; it declares navigation in its manifest and the registry
 * supplies it here (§31.2).
 *
 * Entries merge BY ID rather than being appended. A module claiming `inventory`
 * takes over the reference entry — it does not add a second one beside it, which
 * is exactly the bug this replaced: the inventory module contributed three
 * top-level items that already existed as children of Products, so the admin
 * showed both.
 */
export function composeNavigation(
  handle: string,
  contributed: readonly ContributedNavItem[],
  grantedPermissions: ReadonlySet<string>,
  /**
   * The modules this store has. Given, the rail holds only what the store can
   * open: no row for a module it lacks, and none for a section nobody has built.
   * Omitted, the answer is the whole information architecture.
   */
  availableModules?: ReadonlySet<string>,
): NavSection[] {
  const sections = coreNavigation(handle);
  const has = (item: Omit<NavItem, 'children'>): boolean =>
    availableModules === undefined ||
    (!item.unavailable && (item.modules?.some((id) => availableModules.has(id)) ?? true));
  const shown = (item: Omit<NavItem, 'children'>): boolean =>
    has(item) && grantedPermissions.has(item.permission);

  return sections.map((section) => {
    const items = section.items.map((item) => ({ ...item }));
    const extras = contributed
      .filter((entry) => entry.section === section.id)
      .filter((entry) => !availableModules || !entry.moduleId || availableModules.has(entry.moduleId))
      .sort(
      (a, b) => a.position - b.position,
    );

    for (const entry of extras) {
      const target = entry.parentId
        ? items.find((item) => item.id === entry.parentId)
        : undefined;

      // A parent named but not found: the entry is dropped rather than silently
      // promoted to top level. assertNavigationParents turns this into a boot
      // failure so it never reaches a running admin.
      if (entry.parentId && !target) continue;

      if (target) {
        target.children = mergeById(target.children ?? [], entry.item, entry.position);
      } else {
        const at = items.findIndex((item) => item.id === entry.item.id);
        if (at === -1) {
          // `position` travels with it, so the sort below can place it where the
          // module said rather than wherever the loop happened to finish.
          items.push({
            ...entry.item,
            position: entry.item.position ?? entry.position,
            path: canonicalNavPath(entry.item.path),
          });
        } else {
          const current = items[at]!;
          // A module now provides it, so the reference placeholder's
          // `unavailable` is cleared; its children are kept, because those come
          // from other modules contributing under this parent.
          items[at] = {
            ...current,
            ...defined(entry.item),
            // Same rule as every other place a contribution lands.
            path: canonicalNavPath(entry.item.path ?? current.path),
            children: current.children,
            unavailable: false,
          };
        }
      }
    }

    /**
     * One sort across the reference sections and the contributions together.
     *
     * Contributions used to be appended, so a module's entry landed at the
     * BOTTOM of the rail however small a position it declared — Orders, at
     * position 9, rendered after Analytics. `position` was being read for the
     * order contributions have among THEMSELVES and then thrown away, which is
     * the same defect the partner rail had.
     *
     * Ties keep their existing order, so a section whose items share a position
     * does not shuffle between renders.
     */
    const ordered = items
      .map((item, index) => ({ item, index }))
      .sort(
        (a, b) =>
          (a.item.position ?? Number.MAX_SAFE_INTEGER) -
            (b.item.position ?? Number.MAX_SAFE_INTEGER) || a.index - b.index,
      )
      .map((entry) => entry.item);

    return {
      ...section,
      items: ordered.flatMap((item): NavItem[] => {
        // A parent may be visible while some children are not.
        const children = item.children?.filter(shown);
        const row = { ...item, ...(children ? { children } : {}) };
        if (!item.container && shown(item)) return [row];
        // No screen of its own here, so it leads to the first row it still has.
        const first = children?.[0];
        return first && (item.container || !has(item)) ? [{ ...row, path: first.path }] : [];
      }),
    };
  });
}

/** Replaces the child with this id, keeping its position, or appends it. */

/**
 * A contributed path, forced onto the canonical segment.
 *
 * A module's navigation entry OVERWRITES the core one (see `mergeById`), so a
 * module that names a path we have since moved silently un-moves it in the
 * running admin — the URL still works, because middleware redirects, but the
 * rail is pointing at the old one and nothing looks selected on the new one.
 * That is precisely how this shipped once: source and CI were canonical while
 * the running process served the old paths.
 *
 * CI already refuses a moved segment in OUR manifests. This is the runtime half
 * of the same rule, and it matters for the cases CI cannot see: a module
 * compiled before the move, or one somebody else wrote. Rewritten rather than
 * rejected, because an app with a stale path should lose the argument, not take
 * the admin down with it.
 *
 * Reads the same table as the redirects and the fitness rule.
 */
const canonicalNavPath = (path: string): string => movedAddress(path) ?? path;

function mergeById(
  children: readonly Omit<NavItem, 'children'>[],
  item: NavItem,
  position: number,
): Omit<NavItem, 'children'>[] {
  const next = children.map((child) => ({ ...child }));
  const at = next.findIndex((child) => child.id === item.id);
  const { children: _ignored, ...rest } = item;
  const flat = { ...rest, path: canonicalNavPath(rest.path) };
  // A position below nought asks for a place above the rows the parent has of its own.
  if (at === -1 && position < 0) next.splice(next.filter((child) => (child.position ?? 0) < 0).length, 0, { ...flat, position });
  else if (at === -1) next.push(flat);
  else next[at] = { ...next[at], ...defined(flat), unavailable: false };
  return next;
}

/**
 * Drops keys whose value is `undefined` so they do not overwrite what the
 * reference entry already provides.
 *
 * A module contributing `{ id: 'customers', label: 'Customers' }` carries
 * `icon: undefined` once it has been through a DTO, and a plain spread lets that
 * absence erase the reference icon — which is precisely what it did: every
 * module-owned section lost its glyph and rendered at child indentation.
 */
function defined<T extends object>(value: T): T {
  // Typed as T rather than Partial<T>: only keys that were explicitly undefined
  // are dropped, and a required key is never undefined at runtime. Partial<T>
  // would be more literally accurate and would make every spread of the result
  // lose the required fields it is being merged into.
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}

/**
 * Fails the boot when a module nests navigation under an id that does not exist
 * (§31.7). Capability contracts fail loudly for the same reason: a typo'd
 * `parentId` would otherwise be a menu entry that simply never appears, and a
 * missing menu entry produces a bug report about the *feature* being broken.
 */
/** A rail entry with the answer to "may this seat open it?" attached. */
export interface DescribedNavItem extends Omit<NavItem, 'children'> {
  readonly permitted: boolean;
  /** Whether the store has a module that provides it. */
  readonly available: boolean;
  readonly children?: readonly DescribedNavItem[];
}

export interface DescribedNavSection extends Omit<NavSection, 'items'> {
  readonly items: readonly DescribedNavItem[];
}

/**
 * The whole rail, with each entry carrying whether this seat may open it.
 *
 * `composeNavigation` REMOVES what the seat cannot open, because that is what a
 * rail needs. `GET /platform/navigation` needs the opposite: everything the
 * platform declares, each row answering for itself. A caller asking what exists
 * and a caller asking what one person sees are both legitimate, and an endpoint
 * that merely called the composer would silently lose the completeness property
 * **B82-007** was fixed to give it — which is how an Add menu shipped two of its
 * twelve rows with every test green.
 *
 * It answers for the CORE rail alone. Merging module contributions into it is
 * what a shell does in order to RENDER; an endpoint that reports the two halves
 * separately needs no second copy of that merge, and a copy is how the rail
 * would drift from the admin's.
 */
export function describeNavigation(
  handle: string,
  grantedPermissions: ReadonlySet<string>,
  /** The modules the store has; omitted, every row counts as available. */
  availableModules?: ReadonlySet<string>,
): DescribedNavSection[] {
  const available = (item: Omit<NavItem, 'children'>): boolean =>
    availableModules === undefined ||
    // A row no module claims and nobody has built is not something a store has.
    (item.modules?.some((id) => availableModules.has(id)) ?? !item.unavailable);

  // `children` is destructured out rather than spread: the source type carries
  // plain children and the result carries described ones, so spreading the
  // original would put both shapes on one field.
  const describe = (item: NavItem): DescribedNavItem => {
    const { children, ...rest } = item;
    return {
      ...rest,
      permitted: grantedPermissions.has(item.permission),
      // A heading is there while anything under it is.
      available: item.container ? (children ?? []).some(available) : available(item),
      ...(children
        ? {
            children: children.map((child) => ({
              ...child,
              permitted: grantedPermissions.has(child.permission),
              available: available(child),
            })),
          }
        : {}),
    };
  };

  return coreNavigation(handle).map((section) => ({
    ...section,
    items: section.items.map(describe),
  }));
}

export function assertNavigationParents(
  handle: string,
  contributed: readonly ContributedNavItem[],
): void {
  // The partner and developer rails have parents of their own.
  const known = new Set(
    [...coreNavigation(handle), ...corePartnerNavigation(''), ...coreDeveloperNavigation('')].flatMap((s) =>
      s.items.map((i) => i.id),
    ),
  );
  const declared = new Set(contributed.map((entry) => entry.item.id));

  for (const entry of contributed) {
    if (!entry.parentId) continue;
    if (known.has(entry.parentId) || declared.has(entry.parentId)) continue;
    throw new Error(
      `navigation entry "${entry.item.id}" declares parentId "${entry.parentId}", ` +
        `which is not a known navigation entry`,
    );
  }
}

/**
 * The partner shell's SKELETON: the ACCOUNT, and nothing a module provides.
 *
 * Home at the top, and at the foot the organization itself and the way to the
 * Dev Dashboard, where stores and apps are built. What a partner *does* with
 * the account (sells, lists, publishes, gets paid) is not here. Those rows
 * arrive as `surface: 'partner'` manifest contributions, so a module that is
 * switched off takes its rows along.
 *
 * The people of the organization are a row under it, as payouts are once a
 * module contributes them.
 */
export function corePartnerNavigation(partnerId: string): NavSection[] {
  return [
    {
      id: 'primary',
      label: null,
      items: [
        {
          id: 'overview',
          label: 'Home',
          labelKey: 'nav.partner.overview',
          path: partnerPaths.root(partnerId),
          permission: 'partner.read',
          icon: 'home',
          position: 10,
        },
      ],
    },
    {
      /** Drawn at the foot of the rail, without a heading. */
      id: 'admin',
      label: null,
      items: [
        {
          id: 'organization',
          label: 'Organization',
          labelKey: 'nav.partner.organization',
          path: partnerPaths.settings(partnerId),
          permission: 'partner.read',
          icon: 'organization',
          position: 10,
          children: [
            {
              // Only an owner holds `partner.staff.manage`, so only an owner is
              // shown the door: the composer's filter is the one place that
              // decision is made.
              id: 'team',
              label: 'Users',
              labelKey: 'nav.partner.team',
              path: partnerPaths.team(partnerId),
              permission: 'partner.staff.manage',
              position: 10,
            },
          ],
        },
        {
          id: 'dev-dashboard',
          label: 'Dev dashboard',
          labelKey: 'nav.partner.devDashboard',
          path: developerPaths.root(partnerId),
          permission: 'partner.read',
          icon: 'code',
          position: 20,
        },
      ],
    },
  ];
}

const byPosition = <T extends { readonly position?: number }>(items: readonly T[]): T[] =>
  items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        (a.item.position ?? Number.MAX_SAFE_INTEGER) - (b.item.position ?? Number.MAX_SAFE_INTEGER) ||
        a.index - b.index,
    )
    .map((entry) => entry.item);

/** By id: a module that names an existing row takes it over instead of doubling it. */
function claim<T extends { readonly id: string }>(items: T[], item: T): void {
  const at = items.findIndex((existing) => existing.id === item.id);
  if (at === -1) items.push(item);
  else items[at] = { ...items[at]!, ...defined(item) };
}

/**
 * The merge of the partner's and the developer's rail: one skeleton, whatever
 * modules contribute, the order they state themselves, and no row this seat
 * cannot open. A row whose parent is not there, because the module of the parent
 * is switched off, stands on its own rather than being lost.
 */
function composeShell(
  core: readonly NavSection[],
  id: string,
  contributed: readonly ContributedNavItem[],
  granted: ReadonlySet<string>,
): NavSection[] {
  const rows = contributed.map((entry) => ({
    ...entry,
    item: {
      ...entry.item,
      position: entry.item.position ?? entry.position,
      // The two shells call one organization by two names, and link to each other.
      path: entry.item.path.replace(/:(partnerId|orgId)\b/, id),
    },
  }));

  const parents = new Set([
    ...core.flatMap((section) => section.items.map((item) => item.id)),
    ...rows.filter((entry) => !entry.parentId).map((entry) => entry.item.id),
  ]);

  return core.map((section) => {
    const items: NavItem[] = section.items.map((item) => ({ ...item }));
    for (const entry of rows) {
      if (entry.section !== section.id) continue;
      if (!entry.parentId || !parents.has(entry.parentId)) claim(items, entry.item);
    }

    return {
      ...section,
      items: byPosition(items)
        .filter((item) => granted.has(item.permission))
        .map((item) => {
          const under = [...(item.children ?? [])];
          for (const entry of rows) if (entry.parentId === item.id) claim(under, entry.item);
          const children = byPosition(under).filter((child) => granted.has(child.permission));
          const { children: _all, ...row } = item;
          return children.length > 0 ? { ...row, children } : row;
        }),
    };
  });
}

/**
 * The partner rail a person actually sees: skeleton plus every contribution
 * they hold the permission for.
 *
 * Paths arrive as templates (`/partners/:partnerId/...`) because a manifest is
 * written once and rendered for every partner.
 */
export function composePartnerNavigation(
  partnerId: string,
  contributed: readonly ContributedNavItem[],
  grantedPermissions: ReadonlySet<string>,
): NavSection[] {
  return composeShell(corePartnerNavigation(partnerId), partnerId, contributed, grantedPermissions);
}

/**
 * The Dev Dashboard's SKELETON: the stores somebody builds in, and at the foot
 * the organization and the way back to the partner dashboard. Apps, catalogs
 * and whatever lands next arrive as `surface: 'developer'` contributions.
 */
export function coreDeveloperNavigation(orgId: string): NavSection[] {
  return [
    {
      id: 'primary',
      label: null,
      items: [
        {
          id: 'stores',
          label: 'Stores',
          labelKey: 'nav.developer.stores',
          path: developerPaths.stores(orgId),
          permission: 'partner.read',
          icon: 'store',
          position: 20,
        },
      ],
    },
    {
      id: 'admin',
      label: null,
      items: [
        {
          id: 'organization-settings',
          label: 'Organization settings',
          labelKey: 'nav.developer.organizationSettings',
          path: partnerPaths.settings(orgId),
          permission: 'partner.read',
          icon: 'settings',
          position: 10,
        },
        {
          // Sales, themes and payouts live over there; without a way back this
          // half reads as the whole product.
          id: 'partner-organization',
          label: 'Partner dashboard',
          labelKey: 'nav.developer.partnerOrganization',
          path: partnerPaths.root(orgId),
          permission: 'partner.read',
          icon: 'home',
          position: 20,
        },
      ],
    },
  ];
}

/** The Dev Dashboard rail: skeleton plus every contribution this seat may open. */
export function composeDeveloperNavigation(
  orgId: string,
  contributed: readonly ContributedNavItem[],
  grantedPermissions: ReadonlySet<string>,
): NavSection[] {
  return composeShell(coreDeveloperNavigation(orgId), orgId, contributed, grantedPermissions);
}

/** What stands in the Dev Dashboard's panel while one app is open. */
export function developerAppNavigation(
  orgId: string,
  appId: string,
  /** The modules known to be switched on; functions go with theirs. */
  modules: ReadonlySet<string>,
): readonly NavItem[] {
  const row = (id: string, label: string, labelKey: string, path: string): NavItem => ({
    id, label, labelKey, path, permission: 'partner.read',
  });
  return [
    row('app-overview', 'Overview', 'nav.developer.app.overview', developerPaths.app(orgId, appId)),
    row('app-logs', 'Logs', 'app.overview.logs', developerPaths.appLogs(orgId, appId)),
    row('app-versions', 'Versions', 'app.overview.versions', developerPaths.appVersions(orgId, appId)),
    row('app-health', 'API health', 'app.overview.apiHealth', developerPaths.appApiHealth(orgId, appId)),
    row('app-webhooks', 'Webhooks', 'app.overview.webhooks', developerPaths.appWebhookMonitoring(orgId, appId)),
    ...(modules.has('functions')
      ? [row('app-functions', 'Functions', 'app.overview.functions', developerPaths.appFunctionMonitoring(orgId, appId))]
      : []),
    row('app-settings', 'Settings', 'app.settings.title', developerPaths.appSettings(orgId, appId)),
  ];
}

/** What stands in the partner panel while one app is open. */
export function partnerAppNavigation(partnerId: string, appId: string): readonly NavItem[] {
  const row = (id: string, label: string, labelKey: string, path: string): NavItem => ({
    id, label, labelKey, path, permission: 'partner.read',
  });
  return [
    row('app-overview', 'Overview', 'nav.partner.app.overview', partnerPaths.appOverview(partnerId, appId)),
    row('app-distribution', 'Distribution', 'nav.partner.app.distribution', partnerPaths.appDistribution(partnerId, appId)),
    row('app-history', 'App history', 'nav.partner.app.history', partnerPaths.appHistory(partnerId, appId)),
  ];
}

/**
 * A row in the settings overlay's rail.
 *
 * Named rather than inlined twice, so the two rails cannot drift — which is
 * how one of them would end up with `labelKey` and the other without it.
 */
export interface SettingsNavRow {
  readonly id: string;
  readonly label: string;
  readonly labelKey?: string;
  readonly icon: string;
  /** As `NavItem.modules`. */
  readonly modules?: readonly string[];
  /** Any one of these opens the section for the person looking. */
  readonly permissions: readonly string[];
  /** The row it stands under, once that one is open. Its id is what follows `settings/` in the address. */
  readonly under?: string;
}

/** The settings rail, in the order the reference product renders it. */
export const SETTINGS_NAV: readonly SettingsNavRow[] = [
  { id: 'general', label: 'General', labelKey: 'nav.settings.general', icon: 'general', permissions: ['store.settings.read'] },
  { id: 'plan', label: 'Plan', labelKey: 'nav.settings.plan', icon: 'plan', permissions: ['store.settings.read'] },
  { id: 'billing', label: 'Billing', labelKey: 'nav.settings.billing', icon: 'billing', modules: ['billing'], permissions: ['store.billing.read'] },
  { id: 'payments', label: 'Payments', labelKey: 'nav.settings.payments', icon: 'payments', modules: ['payments'], permissions: ['payments.read'] },
  { id: 'checkout', label: 'Checkout', labelKey: 'nav.settings.checkout', icon: 'checkout', modules: ['checkout'], permissions: ['store.settings.read'] },
  { id: 'customer_accounts', label: 'Customer accounts', labelKey: 'nav.settings.customerAccounts', icon: 'customer-accounts', modules: ['customers'], permissions: ['store.settings.read'] },
  { id: 'shipping', label: 'Shipping and delivery', labelKey: 'nav.settings.shipping', icon: 'shipping', modules: ['delivery'], permissions: ['delivery.read'] },
  { id: 'taxes', label: 'Taxes and duties', labelKey: 'nav.settings.taxes', icon: 'taxes', modules: ['checkout'], permissions: ['store.settings.read'] },
  { id: 'locations', label: 'Locations', labelKey: 'nav.settings.locations', icon: 'locations', modules: ['inventory'], permissions: ['inventory.read'] },
  // Five rows reuse a glyph this set already had, because the concept is the
  // same one — not because a shape was close enough.
  { id: 'markets', label: 'Markets', labelKey: 'nav.settings.markets', icon: 'markets', modules: ['catalog'], permissions: ['store.settings.read'] },
  { id: 'apps', label: 'Apps', labelKey: 'nav.settings.apps', icon: 'apps', modules: ['apps'], permissions: ['store.apps.manage'] },
  { id: 'sales_channels', label: 'Sales channels', labelKey: 'nav.settings.salesChannels', icon: 'sales', modules: ['catalog'], permissions: ['store.settings.read'] },
  { id: 'domains', label: 'Domains', labelKey: 'nav.settings.domains', icon: 'domains', modules: ['storefront'], permissions: ['store.domains.manage'] },
  { id: 'customer_events', label: 'Customer events', labelKey: 'nav.settings.customerEvents', icon: 'customer-events', modules: ['storefront'], permissions: ['store.settings.read'] },
  { id: 'notifications', label: 'Notifications', labelKey: 'nav.settings.notifications', icon: 'bell', permissions: ['store.settings.read', 'store.webhooks.manage'] },
  { id: 'custom_data', label: 'Metafields and metaobjects', labelKey: 'nav.settings.customData', icon: 'metafields', modules: ['content'], permissions: ['content.definitions.manage'] },
  { id: 'languages', label: 'Languages', labelKey: 'nav.settings.languages', icon: 'languages', permissions: ['store.settings.read'] },
  { id: 'privacy', label: 'Customer privacy', labelKey: 'nav.settings.privacy', icon: 'privacy', modules: ['storefront'], permissions: ['store.settings.read'] },
  { id: 'policies', label: 'Policies', labelKey: 'nav.settings.policies', icon: 'policies', modules: ['content'], permissions: ['content.manage'] },
];

/** The organisation-scoped rows the overlay draws above the store's. */
export const SETTINGS_ORG_NAV: readonly SettingsNavRow[] = [
  { id: 'organization-details', label: 'Organization', labelKey: 'nav.settings.organizationDetails', icon: 'organization', permissions: ['organization.read'] },
  { id: 'organization-account', label: 'Users', labelKey: 'nav.settings.organizationAccount', icon: 'team', permissions: ['store.staff.manage', 'store.partners.manage', 'organization.users.read', 'organization.users.manage'] },
  { id: 'organization-account/security', label: 'Security', labelKey: 'nav.settings.organizationSecurity', icon: 'team', under: 'organization-account', permissions: ['organization.security.manage', 'organization.users.read'] },
  { id: 'network-policies', label: 'Network policies', labelKey: 'nav.settings.networkPolicies', icon: 'privacy', permissions: ['organization.security.manage'] },
];
