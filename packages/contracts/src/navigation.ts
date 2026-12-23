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

import { developerPaths, legacyStorePaths, partnerPaths, storePaths } from './urls';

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
   * shell's, where the reference groups the things you do to the ORGANISATION
   * — getting paid, hiring, settings — apart from the work itself.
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
function canonicalNavPath(path: string): string {
  const match = /^(\/store\/[^/]+)\/([^/?#]+)(.*)$/.exec(path);
  if (!match) return path;

  const [, prefix, segment, rest = ''] = match;
  const moved = legacyStorePaths.find((entry) => entry.from === segment);
  return moved ? `${prefix}/${moved.to}${rest}` : path;
}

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
  const known = new Set(coreNavigation(handle).flatMap((s) => s.items.map((i) => i.id)));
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
 * Four entries, and each one exists in every install because core auth serves
 * it — where you are, the stores you build (on the Dev Dashboard, since Batch
 * 03), the apps you publish, and the people holding a seat here. What a partner
 * *does* with the account — sells, lists, gets paid — is not here. Those arrive
 * as `surface: 'partner'` manifest contributions, so installing the module that
 * provides them changes the menu and uninstalling it takes the menu back.
 *
 * That line is not ceremony. The store admin has composed its rail from module
 * manifests since §31.2, and a partner rail with its features written into this
 * file would mean somebody has to come back and edit core to reveal each one. A
 * closed list here is the same defect as a closed list in `PartnerShell`, one
 * package further down.
 *
 * Apps and Team sit on the skeleton side rather than being contributed by auth
 * for a specific reason: `route-coherence` requires a manifest that declares any
 * route to declare a listing route for every resource it exposes, and auth's
 * User / Store / BusinessEntity / Partner resources are opened through the
 * Entity Toolkit rather than declared routes. Adding partner routes to auth
 * would mean either four invented `ListScreen` routes or weakening that rule,
 * and both are worse than this. A module may still claim either entry — the
 * composer merges by id — so neither is closed to extension.
 *
 * Stores points straight at the Dev Dashboard rather than at the partner path
 * that redirects there: a nav entry that bounces is a nav entry whose selected
 * state never matches the URL you land on.
 */
export function corePartnerNavigation(partnerId: string): NavSection[] {
  return [
    {
      id: 'primary',
      label: null,
      items: [
        {
          id: 'overview',
          // The reference calls it Home. The id stays `overview` because that
          // is what a contribution would claim, and renaming ids to match copy
          // is how a module's override silently stops matching.
          label: 'Home',
          labelKey: 'nav.partner.overview',
          path: partnerPaths.root(partnerId),
          permission: 'partner.read',
          icon: 'home',
          position: 10,
        },
        {
          id: 'stores',
          label: 'Stores',
          labelKey: 'nav.partner.stores',
          path: developerPaths.stores(partnerId),
          permission: 'partner.read',
          icon: 'store',
          position: 20,
        },
        {
          id: 'apps',
          // "App distribution" in the reference — and the longer name is the
          // more accurate one: this is what the organisation PUBLISHES, not the
          // apps installed on a store.
          label: 'App distribution',
          labelKey: 'nav.partner.apps',
          path: partnerPaths.apps(partnerId),
          permission: 'partner.read',
          icon: 'apps',
          position: 40,
        },
        /**
         * App ads is deliberately NOT drawn here.
         *
         * The store rail shows reference sections no module provides, because
         * that rail IS the reference's information architecture. This one is
         * not: `partner-navigation` pins the skeleton to what core auth serves,
         * on the reasoning that a partner rail listing selling, listing and
         * getting paid with no module installed is a promise core cannot keep.
         *
         * The reference's `/{partnerId}/ads` path still resolves — to a screen
         * that says placements are not sold here — so a bookmark explains
         * itself instead of 404ing. What it does not do is advertise a section
         * from the rail.
         */
      ],
    },
    {
      /**
       * The reference calls this group Admin and puts payouts, team and
       * settings in it — the organisation itself, rather than the work done
       * through it. Settings is a row here rather than a gear pinned to the
       * bottom, which is where the store admin keeps its own.
       */
      id: 'admin',
      label: 'Admin',
      labelKey: 'nav.section.admin',
      items: [
        {
          // Only an owner holds `partner.staff.manage`, so only an owner is
          // shown the door. A member clicking through to a 403 learns the same
          // thing later and worse — and the composer's permission filter is the
          // single place that decision is made.
          id: 'team',
          label: 'Team',
          labelKey: 'nav.partner.team',
          path: partnerPaths.team(partnerId),
          permission: 'partner.staff.manage',
          icon: 'team',
          position: 20,
        },
        {
          id: 'settings',
          label: 'Settings',
          labelKey: 'nav.partner.settings',
          path: partnerPaths.settings(partnerId),
          permission: 'partner.read',
          icon: 'settings',
          position: 30,
        },
      ],
    },
  ];
}

/**
 * The partner rail a person actually sees: skeleton plus every contribution
 * they hold the permission for.
 *
 * The same merge rules as `composeNavigation`, for the same reasons — by id so
 * a module can claim an entry rather than adding a duplicate beside it, by
 * position so the order is the product's rather than the registration order's,
 * and filtered by grant so an entry nobody can open is never drawn.
 *
 * Paths arrive as templates (`/partners/:partnerId/...`) because a manifest is
 * written once and rendered for every partner. Substituting here rather than in
 * each module is what stops a module needing to know how this platform spells
 * an organisation's URL.
 */
export function composePartnerNavigation(
  partnerId: string,
  contributed: readonly ContributedNavItem[],
  grantedPermissions: ReadonlySet<string>,
): NavSection[] {
  return corePartnerNavigation(partnerId).map((section) => {
    const items = section.items.map((item) => ({ ...item }));

    for (const entry of contributed.filter((candidate) => candidate.section === section.id)) {
      const item = {
        ...entry.item,
        position: entry.item.position ?? entry.position,
        path: entry.item.path.replace(':partnerId', partnerId),
      };
      const at = items.findIndex((existing) => existing.id === item.id);
      if (at === -1) items.push(item);
      // A contribution claiming a skeleton entry takes it over rather than
      // sitting beside it — the same rule the store rail applies.
      else items[at] = { ...items[at]!, ...defined(item) };
    }

    /**
     * One sort across skeleton and contributions together.
     *
     * Sorting only the contributions and appending them was the first version,
     * and it put Sales after Team — because "after everything core has" is not
     * an opinion about where Sales belongs, it is the absence of one. A rail
     * whose owners are peers has to be ordered by what they each declare.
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
      items: ordered.filter((item) => grantedPermissions.has(item.permission)),
    };
  });
}

/**
 * The Dev Dashboard's SKELETON.
 *
 * Two entries, both platform chrome: where the builder works, and the way back
 * to the other half of the split. Everything a builder actually does — apps,
 * catalogs, whatever lands next — arrives as a `surface: 'developer'` manifest
 * contribution, for the same reason the partner rail works that way.
 *
 * This shell was the last one still holding a hardcoded list, which §4.6.2
 * names outright as the anti-pattern: "closed developer rail grown per feature
 * in shell". Adding Apps meant editing `DeveloperShell`, and so would the one
 * after it.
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
          position: 10,
        },
        {
          /**
           * The way back to the other half of the split. Somebody who lands
           * here needs to know distribution, listings and payouts still exist
           * and live over there — a Dev Dashboard with no route back reads as
           * the whole product.
           */
          id: 'partner-organization',
          label: 'Partner organization',
          labelKey: 'nav.developer.partnerOrganization',
          path: partnerPaths.root(orgId),
          permission: 'partner.read',
          icon: 'home',
          position: 90,
        },
      ],
    },
  ];
}

/**
 * The Dev Dashboard rail: skeleton plus every contribution this seat may open.
 *
 * The same merge and the same ordering as the other two shells, deliberately —
 * three rails behaving three ways is how a platform grows three sets of bugs.
 */
export function composeDeveloperNavigation(
  orgId: string,
  contributed: readonly ContributedNavItem[],
  grantedPermissions: ReadonlySet<string>,
): NavSection[] {
  return coreDeveloperNavigation(orgId).map((section) => {
    const items = section.items.map((item) => ({ ...item }));

    for (const entry of contributed.filter((candidate) => candidate.section === section.id)) {
      const item = {
        ...entry.item,
        position: entry.item.position ?? entry.position,
        path: entry.item.path.replace(':orgId', orgId),
      };
      const at = items.findIndex((existing) => existing.id === item.id);
      if (at === -1) items.push(item);
      else items[at] = { ...items[at]!, ...defined(item) };
    }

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
      items: ordered.filter((item) => grantedPermissions.has(item.permission)),
    };
  });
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
  { id: 'customer_events', label: 'Customer events', labelKey: 'nav.settings.customerEvents', icon: 'customer-events', permissions: ['store.settings.read'] },
  { id: 'notifications', label: 'Notifications', labelKey: 'nav.settings.notifications', icon: 'bell', permissions: ['store.webhooks.manage'] },
  { id: 'custom_data', label: 'Metafields and metaobjects', labelKey: 'nav.settings.customData', icon: 'metafields', modules: ['content'], permissions: ['content.definitions.manage'] },
  { id: 'languages', label: 'Languages', labelKey: 'nav.settings.languages', icon: 'languages', permissions: ['store.settings.read'] },
  { id: 'privacy', label: 'Customer privacy', labelKey: 'nav.settings.privacy', icon: 'privacy', permissions: ['store.settings.read'] },
  { id: 'policies', label: 'Policies', labelKey: 'nav.settings.policies', icon: 'policies', modules: ['content'], permissions: ['content.manage'] },
];

/** The two organisation-scoped rows the overlay draws above the store's. */
export const SETTINGS_ORG_NAV: readonly SettingsNavRow[] = [
  { id: 'organization-details', label: 'Organization', labelKey: 'nav.settings.organizationDetails', icon: 'organization', permissions: ['store.staff.manage', 'organization.read', 'organization.manage', 'organization.users.read', 'organization.users.manage'] },
  { id: 'organization-account', label: 'Users', labelKey: 'nav.settings.organizationAccount', icon: 'team', permissions: ['store.staff.manage', 'store.partners.manage', 'organization.users.read', 'organization.users.manage'] },
];
