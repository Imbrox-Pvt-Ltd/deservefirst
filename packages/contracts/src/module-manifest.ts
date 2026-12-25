/**
 * Contracts · module-manifest.ts
 * The module manifest (§31.2) — one declaration from which the platform composes
 * every surface. If it is not declared here, the platform does not load it:
 * routes, events, permissions and entitlements exist only when declared. That is
 * the "follow the rule or nothing works" law of §14.1.
 * Layer: contracts (pure types, no framework).
 */

import type { FieldDefinition, ResourceDefinition } from './resource';

/** Semantic version string, e.g. "1.0.0". */
export type SemVer = string;

/** Every capability a module may declare. Each has a contract (see capability.ts). */
export type CapabilityKey =
  | 'entities'
  | 'resources'
  | 'routes'
  | 'navigation'
  | 'settings'
  | 'permissions'
  | 'events'
  | 'webhooks'
  | 'jobs'
  | 'search'
  | 'commands'
  | 'notifications'
  | 'integrations'
  | 'dashboards'
  | 'metrics'
  | 'seo'
  | 'ai';

/**
 * A typed dependency (§31.9). Declaring `capability` rather than just a name lets
 * an unmet *optional* dependency degrade gracefully instead of crashing (§36.2).
 */
export interface ModuleDependency {
  readonly module: string;
  readonly type: 'required' | 'optional';
  readonly version?: string;
  readonly capability?: CapabilityKey;
  /**
   * What an unmet OPTIONAL dependency costs this module.
   *
   * `disable` (the default) turns the whole module off and the platform still
   * boots. `degrade` keeps it running without the features that needed the
   * other one, which the module has to handle itself: a website is still a
   * website with no catalogue behind it.
   */
  readonly whenMissing?: 'disable' | 'degrade';
}

export interface PermissionDeclaration {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  /** Which role categories may be granted this permission (see roles.ts). */
  readonly categories: readonly string[];
  /**
   * Broader permissions that already hold this one. A narrow permission made
   * for apps names them, and everybody who had the broad one keeps what they
   * could do.
   */
  readonly impliedBy?: readonly string[];
}

/**
 * Categories that belong to somebody other than a store's own staff.
 *
 * `organization` is here, and it was the omission that mattered. The category
 * list in roles.ts keeps `organization` and `store` apart on purpose — an
 * organisation role governs the business, a store role governs one shop — and
 * this helper answers whether a STORE's roles may hold a permission. Reading
 * `organization` as store-grantable collapsed that distinction, so declaring
 * the organisation-scoped permissions (B82-008) put `stores.close`,
 * `stores.transfer` and all three `organization.*` management keys into every
 * store's full-access pool. A permission that is genuinely both says so by
 * carrying both categories, and still passes.
 */
const NON_STORE_CATEGORIES = new Set(['partner', 'platform', 'organization']);

/**
 * Whether a store's roles may be granted this permission.
 *
 * Read from the declared categories rather than the shape of the key. The key
 * prefix was standing in for this — anything named `partner.*` or `platform.*`
 * was kept out of a store's grant pool — which works only for as long as every
 * partner-scoped permission is named after the partner. `referrals.read` and
 * `finance.read` are partner permissions that are not, so the prefix test would
 * have handed both to every store owner the moment a module declared them.
 *
 * The categories are already the authority on who may hold a permission; this
 * just stops a second, weaker answer from being derived from the name.
 */
export function isStoreGrantable(permission: PermissionDeclaration): boolean {
  return permission.categories.some((category) => !NON_STORE_CATEGORIES.has(category));
}

/**
 * A scope a third-party app may ask a merchant for.
 *
 * Deliberately a different vocabulary from staff permissions: a merchant
 * granting an app access is answering a different question from a merchant
 * giving an employee a role, and one list serving both ends up phrased for
 * neither. Apps get coarse, legible scopes; staff get fine-grained permissions.
 *
 * They are different vocabularies but NOT different enforcement. `grants` maps
 * the scope onto the store permissions it implies, and an app's token carries
 * those permissions past the edge — so every authorisation check downstream is
 * the same check, whoever is calling. A second parallel mechanism for apps is
 * how one of the two ends up missing a rule the other has.
 */
export interface ApiScopeDeclaration {
  /** The string an app requests, e.g. `read_products`. */
  readonly key: string;
  readonly label: string;
  readonly description: string;
  /** Grouping for the consent screen: API family → feature → scope. */
  readonly family: string;
  readonly feature: string;
  readonly access: 'read' | 'write';
  /** Store permissions this scope implies once granted. */
  readonly grants: readonly string[];
  /**
   * True when the platform must approve the app before a merchant may be asked
   * for it — customer PII and payment data, not product titles.
   */
  readonly restricted?: boolean;
}

/**
 * A place in a module where a third party's Function may run (§22.3).
 *
 * Declared by the module that owns the decision, because only it knows what
 * the function is being asked and what a useful answer looks like.
 */
export interface FunctionPointDeclaration {
  /** e.g. `orders.quote.validate`. */
  readonly key: string;
  readonly label: string;
  readonly description: string;
  /**
   * What happens when a deployed function traps, times out, or answers with
   * nonsense.
   *
   * The most important field here, and the one nobody thinks about until it
   * happens. `allow` means a broken third-party function does not stop the
   * merchant working; `deny` means the decision is too important to make
   * without the answer. A module choosing `deny` is choosing to let somebody
   * else's bug halt part of the store, which is sometimes right and never
   * accidental.
   */
  readonly onFailure: 'allow' | 'deny';
  /** Shown to an author so they can see the shape without deploying. */
  readonly inputExample: string;
}

/**
 * A place in a screen where a third party's UI extension may render (§22.2).
 *
 * Declared by the module owning the screen, because only it knows what is
 * sensible to hand an extension — and `context` is the whole of what a third
 * party learns about the merchant's data on that screen, so it is written out
 * rather than being "whatever the page had".
 */
export interface ExtensionSurfaceDeclaration {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  /** Field names passed to the extension. Everything here is visible to it. */
  readonly context: readonly string[];
  /** Action ids this surface will honour when an extension raises one. */
  readonly actions: readonly string[];
}

/** A UI route contributed by the module. Screens map to §8.3 templates. */
export interface RouteDeclaration {
  readonly path: string;
  readonly screen: 'ListScreen' | 'DetailScreen' | 'CreateScreen' | 'SettingsScreen' | 'CustomScreen';
  readonly entity?: string;
  readonly permission: string;
  /** Overlay routes render above the parent, which stays mounted (§8.5). */
  readonly presentation?: 'page' | 'overlay' | 'drawer';
  /**
   * Paths in OTHER modules that this route deliberately takes precedence over.
   *
   * `/products/inventory` sits inside catalog's `/products/:id`. That is not an
   * accident to be renamed away — it is the reference product's information
   * architecture, and inventory genuinely belongs under products. What makes
   * cross-module shadowing dangerous is not the shadow, it is that neither
   * author ever said which should win, leaving reachability to whichever router
   * happens to be underneath.
   *
   * Declaring it here makes the precedence a reviewed decision: the collision
   * rule accepts the overlap only when the more specific route names the one it
   * covers, and the composer registers in that order rather than trusting the
   * router's defaults.
   */
  readonly shadows?: readonly string[];
}

/**
 * Which rail an entry belongs to.
 *
 * The admin is not the only shell any more. A partner organisation has its own
 * chrome with its own destinations, and `section: 'primary'` means a different
 * rail depending on which one you are in — so the surface is stated rather than
 * inferred from the section id. Absent means `store`, because every navigation
 * declaration written before partners existed meant the store admin.
 *
 * Paths are templates per surface: `:handle` for a store, `:partnerId` for a
 * partner, `:orgId` for the Dev Dashboard. The shell substitutes the one it is
 * rendering.
 */
export type NavigationSurface = 'store' | 'partner' | 'developer';

export interface NavigationDeclaration {
  readonly id: string;
  /**
   * The English words, kept as the fallback and as documentation.
   *
   * A module written before `labelKey` existed still renders — in English, in
   * every language, which is the state **B70-004** measured. New entries should
   * carry both: the key is what a shell renders, this is what a reader of the
   * manifest sees without opening a catalogue.
   */
  readonly label: string;
  /**
   * The catalogue key a shell translates at the render edge (**B70-004**).
   *
   * Nav labels are DATA a shell prints, so they cannot be `t()`-ed where they
   * are written — a manifest has no translator and must not import one. The key
   * travels with the entry and the shell resolves it, which is the same shape
   * a refusal's `reason` uses one layer down (§4.9.4).
   *
   * Optional so an unmigrated module degrades to English rather than to a raw
   * key on a merchant's rail.
   */
  readonly labelKey?: string;
  readonly path: string;
  readonly icon?: string;
  readonly surface?: NavigationSurface;
  /**
   * The group within the surface's rail. `sales-channels` and `apps` are the
   * store admin's; `admin` is the partner shell's group for the organisation
   * itself — payouts, team, settings.
   */
  readonly section: 'primary' | 'sales-channels' | 'apps' | 'settings' | 'admin';
  readonly position: number;
  readonly permission: string;
  /**
   * The id of the nav entry this one belongs under. Inventory, purchase orders
   * and transfers are children of Products in the reference admin, but they are
   * owned by the inventory module — without this they can only be contributed as
   * top-level siblings, which is how they were wrongly rendered before.
   *
   * An unknown parent is a boot failure rather than a silent promotion to
   * top-level: a nav entry quietly appearing in the wrong place is the kind of
   * defect nobody files a bug for, they just stop trusting the menu.
   */
  readonly parentId?: string;
  readonly children?: readonly Omit<NavigationDeclaration, 'section' | 'children'>[];
}

export type SettingFieldKind =
  | 'text' | 'textarea' | 'number' | 'boolean' | 'select'
  | 'money' | 'date' | 'json' | 'secret';

/**
 * Schema-driven settings (§31.9): the module declares the schema, the runtime
 * generates the UI, API, validation, storage and docs — and contributes it into
 * a *shared* settings group rather than adding a page of its own.
 */
export interface SettingDeclaration {
  readonly key: string;
  readonly label: string;
  readonly description?: string;
  readonly group: string;
  readonly section: string;
  readonly kind: SettingFieldKind;
  readonly scope: 'organization' | 'store' | 'user';
  readonly defaultValue?: unknown;
  readonly options?: readonly { value: string; label: string }[];
  readonly required?: boolean;
  readonly permission: string;
}

export interface EventDeclaration {
  /** `{context}.{aggregate}.{pastTenseVerb}` — e.g. catalog.product.published (§14.4). */
  readonly type: string;
  readonly version: number;
  readonly label: string;
  readonly description: string;
  readonly direction: 'emits' | 'consumes';
  /** What an app must be allowed to read to be told of this. Without one, no app is. */
  readonly permission?: string;
}

export interface WebhookDeclaration {
  readonly topic: string;
  readonly eventType: string;
  readonly description: string;
}

export interface JobDeclaration {
  readonly key: string;
  readonly label: string;
  /** Cron expression run by the central scheduler (§35.4) — never OS crontab. */
  readonly schedule: string;
  readonly tenantScoped: boolean;
  readonly maxAttempts: number;
}

export interface SearchProviderDeclaration {
  readonly entity: string;
  readonly indexKey: string;
  readonly permission: string;
  readonly fields: readonly string[];
}

export interface CommandDeclaration {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly permission: string;
  readonly keywords?: readonly string[];
}

export interface NotificationDeclaration {
  readonly key: string;
  readonly label: string;
  readonly eventType: string;
  readonly channels: readonly ('in-app' | 'email' | 'webhook' | 'sms')[];
  readonly audience: 'store' | 'organization' | 'platform';
}

export interface DashboardWidgetDeclaration {
  readonly id: string;
  readonly label: string;
  /** Which dashboard it appears on — `home`, `analytics`, `growth`. */
  readonly slot: string;
  readonly permission: string;
  readonly size: 'small' | 'medium' | 'large' | 'full';
  /**
   * The metric this widget shows, resolved by the module that declared it.
   *
   * A widget without one is a label and a box. Naming the metric here rather
   * than embedding a query keeps the declaration free of SQL and keeps the
   * module in charge of what its own numbers mean.
   */
  readonly metric?: string;
  /**
   * What kind of card this is.
   *
   * `metric` is a number and is the default, because every widget was one until
   * the reference's own home turned out to lead with something else: a set-up
   * checklist. A checklist is not a metric with extra fields — its steps are
   * separate questions with separate answers and separate destinations — so it
   * is named rather than inferred from which optional fields happen to be set.
   *
   * The other three are what a home is made of once the store is set up:
   *
   * - `list`: the few records worked on last, answered by `rows`.
   * - `waiting`: a metric that asks for something, shown as a line with its count.
   * - `action`: a way to start something. It has a `href`, or a `link` answered
   *   by the module when the address depends on the store.
   */
  readonly kind?: 'metric' | 'checklist' | 'list' | 'waiting' | 'action';
  /**
   * For a checklist: the key the declaring module answers with its steps, the
   * same way `metric` names a number. Keeps the declaration free of queries.
   */
  readonly steps?: string;
  /** For a list: the key the declaring module answers with its rows. */
  readonly rows?: string;
  /** For an action: the key the declaring module answers with an address outside the admin. */
  readonly link?: string;
  /** For an action: a glyph by name, as in the navigation. */
  readonly icon?: string;
  /** What the viewer must hold besides `permission`, where one right is not enough to use the card. */
  readonly alsoNeeds?: readonly string[];
  readonly format?: 'number' | 'money' | 'percent' | 'duration';
  /** Where clicking through goes, usually the list this counts. */
  readonly href?: string;
  /** Lower sorts first within a slot. */
  readonly position?: number;
  /** Shown under the value — what it is counting, in the merchant's words. */
  readonly description?: string;
}

export interface UsageFeatureDeclaration {
  readonly key: string;
  readonly label: string;
  readonly unitLabel: string;
  readonly window: 'daily' | 'monthly' | 'billing-period';
  readonly defaultLimit: number | null;
}

export interface EntityDeclaration {
  readonly name: string;
  readonly tableName: string;
  /**
   * Which boundary owns this entity's rows. Defaults to `store` — the canonical
   * tenant boundary. Identity tables are the exception: a User is global and an
   * Organization spans stores, so forcing a store_id onto them would be a lie
   * the isolation checks would then try to enforce.
   */
  readonly scope?: 'store' | 'organization' | 'platform';
  /** Entity Toolkit opt-ins (§12.1); everything defaults on unless disabled. */
  readonly toolkit?: {
    readonly metafields?: boolean;
    readonly metaobjects?: boolean;
    readonly tags?: boolean;
    readonly timeline?: boolean;
    readonly audit?: boolean;
    readonly savedViews?: boolean;
    readonly bulkActions?: boolean;
    readonly importExport?: boolean;
    readonly softDelete?: boolean;
    readonly seo?: boolean;
  };
  readonly translatableFields?: readonly string[];
  readonly moneyFields?: readonly string[];
  /**
   * Columns for an entity with no admin resource — sessions, memberships and
   * the like. Entities that DO have a resource take their columns from it, so
   * there is still exactly one declaration per entity.
   */
  readonly fields?: readonly FieldDefinition[];
  /**
   * Lookups that need more than one column.
   *
   * Field names, in the order they are searched. The boundary column goes in
   * front by itself, so an index that ignores the tenant cannot be written.
   * Declared here as well as in the migration that adds it: development builds
   * its schema from this and production from that, and an index in only one of
   * them is a query that is fast where nobody is waiting.
   */
  readonly indexes?: readonly {
    readonly name: string;
    readonly fields: readonly string[];
    /** Two rows of one store may not agree on all of these. Empty is not a value. */
    readonly unique?: boolean;
  }[];
  /**
   * The field a handle is unique within, where one per store is too strict: a
   * recipe and an event may both be called `summer`.
   */
  readonly handleWithin?: string;
  /**
   * Rows worked out from other rows, to be searched and nothing else.
   *
   * They get the tenant, the declared fields and the declared indexes. There are
   * many of them and they are never read on their own, so a handle, a version
   * and the three indexes every record has would only make each write slower.
   */
  readonly derived?: boolean;
}

/**
 * The complete manifest. Each key is a registry the platform composes at boot;
 * declaring a capability without its required pieces fails the load loudly
 * (§31.7) rather than degrading silently.
 */
export interface ModuleManifest {
  readonly id: string;
  readonly version: SemVer;
  readonly label: string;
  readonly description: string;

  /** Gates enable/disable and billing (§5.3). */
  readonly entitlementKey: string;
  readonly dependsOn: readonly ModuleDependency[];
  readonly capabilities: readonly CapabilityKey[];
  /**
   * Who has this module before an operator has decided. Absent means `off`.
   *
   * `public` is for what the platform and a plain website cannot do without.
   * Everything else ships dark and is released on purpose: deploying code and
   * giving it to every store are two decisions.
   */
  readonly initialRelease?: 'off' | 'public';

  readonly entities?: readonly EntityDeclaration[];
  readonly resources?: readonly ResourceDefinition[];
  readonly routes?: readonly RouteDeclaration[];
  readonly navigation?: readonly NavigationDeclaration[];
  readonly settings?: readonly SettingDeclaration[];
  readonly permissions?: readonly PermissionDeclaration[];
  /** Scopes third-party apps may request against this module (§23.2). */
  readonly apiScopes?: readonly ApiScopeDeclaration[];
  /** Places a third party's Function may run (§22.3). */
  readonly functionPoints?: readonly FunctionPointDeclaration[];
  /** Places a third party's UI extension may render (§22.2). */
  readonly extensionSurfaces?: readonly ExtensionSurfaceDeclaration[];
  readonly events?: readonly EventDeclaration[];
  readonly webhooks?: readonly WebhookDeclaration[];
  readonly jobs?: readonly JobDeclaration[];
  readonly searchProviders?: readonly SearchProviderDeclaration[];
  readonly commands?: readonly CommandDeclaration[];
  readonly notifications?: readonly NotificationDeclaration[];
  readonly dashboards?: readonly DashboardWidgetDeclaration[];
  readonly usageFeatures?: readonly UsageFeatureDeclaration[];

  /** Named slots this module exposes for others to extend (§31.8). */
  readonly slots?: readonly { readonly id: string; readonly description: string }[];

  readonly lifecycle?: {
    readonly startup: 'eager' | 'lazy';
  };
}
