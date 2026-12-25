/**
 * Web · lib/types.ts
 * Wire shapes shared by the admin screens. These mirror the API's response
 * envelope; domain types come from @deservefirst/contracts rather than being
 * redefined here.
 * Layer: web/lib.
 */

import type { ContentTypeSettings, CustomFieldType, FieldRules } from '@deservefirst/contracts';

export interface ApiResponse<T> {
  readonly data: T | null;
  readonly meta: {
    readonly requestId: string;
    readonly pagination?: {
      readonly hasNextPage: boolean;
      readonly hasPreviousPage: boolean;
      readonly startCursor: string | null;
      readonly endCursor: string | null;
      readonly totalCount?: number;
    };
  };
  readonly errors: readonly {
    readonly code: string;
    readonly title: string;
    readonly detail: string;
    readonly status: number;
    /** Which field or file this one is about, when it is about one. */
    readonly pointer?: string;
    /**
     * The catalogue key for this refusal, and what to interpolate (§4.9.4).
     *
     * `detail` is the platform's English sentence — right for a log, wrong for
     * a merchant working in French. When `reason` is present the admin renders
     * `t(reason, params)` and the English is never shown.
     */
    readonly reason?: string;
    readonly params?: Readonly<Record<string, string | number>>;
  }[];
}

/** Money crosses the wire as a decimal string — JSON has no exact decimal type. */
export interface MoneyDto {
  readonly amount: string;
  readonly currency: string;
}

export interface ProductVariantDto {
  readonly id: string;
  readonly sku: string | null;
  /** Keyed by option name; meaningless without the product's optionNames order. */
  readonly optionValues: Readonly<Record<string, string>>;
  readonly price: MoneyDto;
  readonly inventoryQuantity: number;
}

export interface ProductDto {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly description: string;
  readonly status: 'draft' | 'active' | 'archived';
  readonly vendor: string | null;
  readonly productType: string | null;
  readonly price: MoneyDto;
  readonly compareAtPrice: MoneyDto | null;
  readonly publishedChannels: readonly string[];
  readonly optionNames: readonly string[];
  readonly variants: readonly ProductVariantDto[];
  readonly version: number;
}

/**
 * A page's search listing, plus the preview the platform builds from it.
 *
 * `preview` is computed by core rather than by the screen — the same rules the
 * storefront will use — so what a merchant is shown is what will actually be
 * rendered rather than a mock-up that agrees with it by coincidence.
 */
/**
 * A product's search listing.
 *
 * Structurally identical to `PageSeoDto` and named separately on purpose: the
 * two endpoints are free to diverge — a product's preview carries its own
 * storefront URL and its own fallback description — and an alias would hide the
 * day one of them gains a field the other does not.
 */
export type ProductSeoDto = PageSeoDto;

/**
 * What one line of an imported file became (**B17-009**).
 *
 * A created row and a refused row are one union rather than two lists, because
 * the merchant reads this in file order: "line 5 was refused" is only useful
 * next to lines 4 and 6.
 */
export type ProductImportRowDto =
  | {
      readonly line: number;
      readonly status: 'created';
      readonly productId: string;
      readonly handle: string;
      readonly title: string;
      readonly redirectFrom: string | null;
      readonly tags: number;
      readonly variants: number;
      readonly variantsNotPriced: number;
      /** Whether its photograph came across, and why not when it did not. */
      readonly imaged: boolean;
      readonly imageError: string | null;
      readonly metafields: number;
      readonly metafieldErrors: readonly string[];
    }
  | {
      /** A row that added a variant to the product a previous line created. */
      readonly line: number;
      readonly status: 'variant';
      readonly title: string | null;
      readonly productId: string;
      readonly handle: string;
    }
  | {
      readonly line: number;
      readonly status: 'refused';
      readonly title: string | null;
      readonly errors: readonly { line: number; column: string; message: string }[];
    };

export interface ProductImportReportDto {
  readonly created: number;
  readonly refused: number;
  readonly redirects: number;
  /** Products that got at least one tag (**B44-001**). */
  readonly tagged: number;
  /** Products whose photograph came across (**B47-002**). */
  readonly imaged: number;
  /** Custom field values written, and columns this store has no definition for. */
  readonly metafields: number;
  readonly metafieldsWithoutDefinition: readonly string[];
  /** Variants created across every product, and how many the file never priced. */
  readonly variants: number;
  readonly variantsNotPriced: number;
  readonly collectionsJoined: readonly string[];
  /** Collection names the file mentioned and the store does not have. */
  readonly collectionsNotFound: readonly string[];
  /** Columns the file carried that the import does not read. */
  readonly ignoredColumns: readonly string[];
  readonly rows: readonly ProductImportRowDto[];
}

/** One line of an imported redirect map (**B17-009**). */
export interface RedirectImportReportDto {
  readonly created: number;
  /** Sources already here, which took the file's target. */
  readonly updated: number;
  readonly refused: number;
  readonly rows: readonly {
    readonly line: number;
    readonly from: string;
    readonly to: string;
    readonly status: 'created' | 'updated' | 'refused';
    /**
     * A catalogue KEY and its values, never a sentence (**B74-002**).
     *
     * A refused row used to carry the API's English message, so an import of
     * nine bad rules printed nine English lines under a French banner — the
     * same defect as the form, multiplied, somewhere nobody thought to look.
     */
    readonly reason?: string;
    readonly params?: Readonly<Record<string, string | number>>;
  }[];
}

/**
 * The store's Product custom-field definitions and one product's values
 * (**B49-003**).
 *
 * Both in one shape because the screen needs both to draw a single field: the
 * definition supplies the label and the type, the values supply what is in it.
 */
export interface ProductMetafieldsDto {
  readonly definitions: readonly {
    readonly id: string;
    readonly namespace: string;
    readonly key: string;
    readonly valueType: string;
    readonly name?: string;
    readonly description?: string | null;
  }[];
  /** Keyed `namespace.key`. May contain values whose definition has been deleted. */
  readonly values: Readonly<Record<string, string>>;
}

/** One thing that happened to a product (**B51-001**). */
export interface ProductHistoryEntryDto {
  readonly id: string;
  readonly message: string;
  /** ISO — the screen decides how to phrase "three days ago". */
  readonly at: string;
  readonly kind: string;
  readonly actorLabel: string;
  readonly changes: readonly { field: string }[];
}

/**
 * A product in one of the store's other languages (**B51-004**).
 *
 * `locale: null` is the honest answer for a store that publishes in one
 * language: there is nothing to translate into yet, and it is not an empty form
 * — it is a screen that says so and points at Settings.
 */
export interface ProductTranslationsDto {
  /** Every language the store publishes in, its default first. */
  readonly locales: readonly string[];
  /** The ones a product can be translated into — the default excluded. */
  readonly translatable: readonly string[];
  readonly locale: string | null;
  readonly entries: readonly {
    readonly field: string;
    readonly source: string;
    readonly value: string;
    /** The source text changed after this was written. */
    readonly outdated: boolean;
    /** Which text this was; sent back with a change to it. */
    readonly revision?: string;
  }[];
  /**
   * What a renamed BLOG did to the addresses underneath it (**B62-004**).
   *
   * Only blogs send this, because only a blog's handle is a segment of another
   * entity's address: moving it moves every post URL in it, so the save
   * reports how many redirects were written and which addresses already had a
   * rule of the merchant's own. Absent everywhere else, and absent on a blog
   * save that did not move an address.
   */
  readonly addressFanOut?: {
    readonly written: number;
    readonly skipped: readonly string[];
  };
}

/** A blog: what its posts are filed under (**B55-005**). */
export interface BlogDto {
  readonly id: string;
  readonly title: string;
  readonly handle: string;
  readonly commentPolicy?: string;
  readonly version: number;
}

/** A collection's search listing. Same shape, same reason for its own name. */
export type CollectionSeoDto = PageSeoDto;

/** A blog post's search listing. */
export type BlogPostSeoDto = PageSeoDto;

export interface PageSeoDto {
  readonly title: string | null;
  readonly description: string | null;
  readonly canonicalUrl: string | null;
  readonly ogImageUrl: string | null;
  readonly noIndex: boolean;
  readonly noFollow: boolean;
  readonly preview: {
    readonly title: string;
    readonly url: string;
    readonly description: string;
    readonly warnings: readonly string[];
  };
}

/** A catalog a partner organisation offers. */
export interface CatalogDto {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly description: string;
  readonly status: 'draft' | 'published' | 'archived';
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** A file in the media library, as the API returns it — row plus public URL. */
export interface FileDto {
  readonly id: string;
  readonly name: string;
  readonly alt: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly storageKey: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly status: 'ready' | 'archived';
  readonly createdAt: string;
  /** Goes up on every edit; sent back so a stale page cannot overwrite one. */
  readonly version: number;
  readonly contentVersion: string | null;
  /** Part of it could not be read, so it may still say where it was taken. */
  readonly unchecked: boolean;
  readonly focalPoint: { readonly x: number; readonly y: number } | null;
  /** Built by the storage provider. The admin never constructs this (R2). */
  readonly url: string;
}

export interface NavigationDto {
  readonly moduleId: string;
  readonly id: string;
  readonly label: string;
  /**
   * The catalogue key the shell renders instead of `label` (**B70-004**).
   *
   * Optional on the wire as well as in the manifest: an older module — or an
   * app contributing a menu entry through the `admin.menu` filter — sends only
   * words, and the shell falls back to them rather than printing a raw key.
   */
  readonly labelKey?: string;
  readonly path: string;
  /** Which shell's rail this belongs to; absent means the store admin. */
  readonly surface?: 'store' | 'partner' | 'developer';
  readonly section: 'primary' | 'sales-channels' | 'apps' | 'settings' | 'admin';
  readonly position: number;
  readonly permission: string;
  /** Nests the entry under a core section — see NavigationDeclaration.parentId. */
  readonly parentId?: string;
  readonly icon?: string;
}

export interface SettingDto {
  readonly moduleId: string;
  readonly key: string;
  readonly label: string;
  readonly description?: string;
  readonly group: string;
  readonly section: string;
  readonly kind: string;
  readonly scope: 'organization' | 'store' | 'user';
  readonly defaultValue?: unknown;
  readonly options?: readonly { value: string; label: string }[];
}

/** Formats a wire Money for display. Presentation only — never for arithmetic. */
export function formatMoney(money: MoneyDto, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: money.currency,
  }).format(Number(money.amount));
}

export interface RequestLineDto {
  readonly id: string;
  readonly productId: string;
  readonly title: string;
  readonly sku: string | null;
  readonly quantity: number;
  readonly listPrice: MoneyDto;
  /** Null until the merchant has priced this line. */
  readonly quotedPrice: MoneyDto | null;
  readonly note: string | null;
}

export interface RequestDto {
  readonly id: string;
  readonly reference: string;
  readonly customerId: string | null;
  readonly contactEmail: string | null;
  readonly contactName: string | null;
  readonly status: 'draft' | 'submitted' | 'quoted' | 'accepted' | 'declined' | 'expired' | 'cancelled';
  readonly currency: string;
  readonly note: string | null;
  readonly quoteExpiresAt: string | null;
  readonly submittedAt: string | null;
  readonly version: number;
  /** Quoted where quoted, list otherwise. Deliberately not a total: no tax. */
  readonly subtotal: MoneyDto;
  readonly lines: readonly RequestLineDto[];
}

export interface LocationDto {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly countryCode: string;
  readonly fulfilsOrders: boolean;
  readonly archivedAt: string | null;
  readonly version: number;
}

export interface InventoryLevelDto {
  readonly id: string;
  readonly locationId: string;
  readonly productId: string;
  readonly variantId: string | null;
  readonly title: string;
  readonly sku: string | null;
  readonly onHand: number;
  readonly committed: number;
  readonly incoming: number;
  /** Derived from on hand and committed — never negative, even when on hand is. */
  readonly available: number;
  readonly version: number;
}

export interface AdjustmentDto {
  readonly id: string;
  readonly locationId: string;
  readonly productId: string;
  readonly variantId: string | null;
  readonly delta: number;
  readonly reason: string;
  readonly reference: string | null;
  readonly occurredAt: string;
}

export interface PurchaseOrderLineDto {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string | null;
  readonly title: string;
  readonly ordered: number;
  readonly received: number;
}

export interface PurchaseOrderDto {
  readonly id: string;
  readonly reference: string;
  readonly supplierName: string;
  readonly destinationLocationId: string;
  readonly status: 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled';
  readonly expectedAt: string | null;
  readonly lines: readonly PurchaseOrderLineDto[];
  readonly version: number;
}

export interface TransferLineDto {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string | null;
  readonly title: string;
  readonly quantity: number;
  readonly receivedQuantity: number;
}

export interface TransferDto {
  readonly id: string;
  readonly reference: string;
  readonly originLocationId: string;
  readonly destinationLocationId: string;
  readonly status: 'draft' | 'in-transit' | 'received' | 'cancelled';
  readonly lines: readonly TransferLineDto[];
  /** Units that have left the origin but not arrived — owned by neither. */
  readonly inTransit: number;
  readonly version: number;
}

export interface ConditionDto {
  readonly field: string;
  readonly operator: string;
  readonly value: string;
}

export interface CollectionDto {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly description: string;
  readonly type: 'manual' | 'automated';
  readonly match: 'all' | 'any';
  readonly conditions: readonly ConditionDto[];
  /** Applied after inclusion and always winning — see the rule engine. */
  readonly exclusions: readonly ConditionDto[];
  readonly productIds: readonly string[];
  readonly sortOrder: string;
  readonly version: number;
}

export interface CustomerDto {
  readonly id: string;
  readonly displayName: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly state: string;
  /** Only "subscribed" permits marketing — see the customers module. */
  readonly emailConsent: string;
  readonly smsConsent: string;
  readonly locale: string;
  readonly taxExempt: boolean;
  readonly ordersCount: number;
  readonly totalSpent: MoneyDto;
  readonly version: number;
}

export interface PageDto {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly body: string;
  readonly status: 'draft' | 'published';
  readonly templateSuffix: string | null;
  readonly publishedAt: string | null;
  /** When it will publish itself, if a moment was promised. */
  readonly scheduledAt?: string | null;
  readonly version: number;
  /** The store's own fields, by `namespace.key`. Absent on the list. */
  readonly fields?: Readonly<Record<string, unknown>>;
  /** After a restore: fields that kept what they hold now. */
  readonly fieldsKept?: readonly string[];
  /**
   * Where this page can be read on the live storefront, when it is published
   * and the platform knows the store's host. Built by the API — the admin has
   * no business guessing a storefront origin. Absent on the list, which does
   * not ask for it.
   */
  readonly previewUrl?: string | null;
}

export interface MetaobjectFieldDto {
  readonly key: string;
  readonly name: string;
  readonly type: CustomFieldType;
  readonly required: boolean;
  readonly description: string | null;
  /** The content type an entry field takes its entries from. */
  readonly contentTypeId?: string | null;
  readonly rules?: FieldRules;
  readonly filterable?: boolean;
  readonly uniqueValues?: boolean;
}

export interface MetaobjectDefinitionDto {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly description: string | null;
  readonly fields: readonly MetaobjectFieldDto[];
  /** The field whose value names an entry in lists. */
  readonly displayNameKey: string | null;
  readonly hiddenFields: readonly MetaobjectFieldDto[];
  readonly settings: ContentTypeSettings;
  readonly version: number;
}

export interface MetaobjectEntryDto {
  readonly id: string;
  readonly definitionId: string;
  readonly handle: string;
  readonly values: Readonly<Record<string, unknown>>;
  readonly status: 'draft' | 'published';
  readonly publishedAt: string | null;
  readonly templateSuffix: string | null;
  /** Resolved server-side: the naming rule belongs with the definition. */
  readonly displayName: string;
  readonly version: number;
}

/** Where a resolved value came from — see the settings resolution chain. */
export type SettingSource = 'store' | 'platform' | 'environment' | 'default';

export interface ResolvedSettingDto {
  readonly key: string;
  readonly value: unknown;
  readonly source: SettingSource;
  /** What it would fall back to if this store's value were cleared. */
  readonly inherited: unknown;
}

export interface DashboardWidgetDto {
  readonly id: string;
  readonly moduleId: string;
  readonly label: string;
  readonly description: string | null;
  readonly size: 'small' | 'medium' | 'large' | 'full';
  readonly format: 'number' | 'money' | 'percent' | 'duration';
  readonly href: string | null;
  readonly value: number | null;
  /** Set when the value could not be produced — the card says so rather than lying. */
  readonly unavailable: string | null;
  readonly kind?: 'metric' | 'checklist' | 'list' | 'waiting' | 'action';
  readonly steps?: readonly SetupStepDto[] | null;
  /** The records of a `list` card. */
  readonly rows?: readonly DashboardRowDto[] | null;
  /** The glyph of an `action`, by name. */
  readonly icon?: string | null;
  /** The address of an `action` leaves the admin. */
  readonly external?: boolean;
}

/** One record of a `list` card. The title is somebody's own words; the status is a catalogue key. */
export interface DashboardRowDto {
  readonly id: string;
  readonly title: string;
  readonly status: { readonly label: string; readonly tone: 'success' | 'info' | 'attention' } | null;
  readonly at: string | null;
  readonly href: string;
}

/** One step of the set-up guide, answered from real state on every render. */
export interface SetupStepDto {
  readonly id: string;
  readonly label: string;
  readonly description: string | null;
  readonly done: boolean;
  readonly href: string | null;
  /** The words of its button, as a catalogue key. */
  readonly action?: string;
  /** Which drawing goes with it, by name. */
  readonly art?: string;
}

export interface SegmentConditionDto {
  readonly field: string;
  readonly operator: 'equals' | 'notEquals' | 'greaterThan' | 'lessThan';
  readonly value: string;
}

export interface SegmentDto {
  readonly id: string;
  readonly name: string;
  readonly match: 'all' | 'any';
  readonly conditions: readonly SegmentConditionDto[];
  readonly version: number;
  /** Computed on read — a segment stores the question, never the answer. */
  readonly count?: number;
  readonly capped?: boolean;
}

export interface CompanyLocationDto {
  readonly id: string;
  readonly name: string;
  readonly addressLine1: string | null;
  readonly city: string | null;
  readonly countryCode: string;
  readonly paymentTerms: 'due-on-receipt' | 'net-15' | 'net-30' | 'net-60' | 'prepaid';
  /** Exact minor units as a string; money never crosses as a float. */
  readonly creditLimitMinor: string | null;
  readonly isDefault: boolean;
}

export interface CompanyContactDto {
  readonly id: string;
  /** A link to the person's own customer record, never a copy of it. */
  readonly customerId: string;
  readonly role: 'ordering' | 'viewing' | 'admin';
  readonly locationIds: readonly string[];
  readonly isPrimary: boolean;
}

export interface CompanyDto {
  readonly id: string;
  readonly name: string;
  readonly externalId: string | null;
  readonly status: 'active' | 'on-hold' | 'closed';
  readonly note: string | null;
  readonly locations: readonly CompanyLocationDto[];
  readonly contacts: readonly CompanyContactDto[];
  readonly version: number;
}

export interface WebhookSubscriptionDto {
  readonly id: string;
  readonly eventType: string;
  readonly url: string;
  readonly status: 'active' | 'paused' | 'disabled';
  readonly consecutiveFailures: number;
  readonly disabledReason: string | null;
  readonly version: number;
  /** Present only on the create response — see the actions file. */
  readonly secret?: string;
}

export interface WebhookDeliveryDto {
  readonly id: string;
  readonly subscriptionId: string;
  /** Stable across retries, so a receiver can deduplicate on it. */
  readonly eventId: string;
  readonly eventType: string;
  readonly status: 'pending' | 'delivered' | 'failed' | 'dead';
  readonly attempts: number;
  readonly responseStatus: number | null;
  readonly error: string | null;
  readonly nextAttemptAt: string | null;
  readonly deliveredAt: string | null;
}

export interface WebhookEventDto {
  readonly type: string;
  readonly label: string;
  readonly description: string | null;
  readonly moduleId: string;
}

export interface PartnerAccessDto {
  readonly id: string;
  readonly partnerId: string;
  readonly partnerName: string;
  readonly status: 'pending' | 'active' | 'paused' | 'revoked';
  readonly accessLevel: 'full' | 'limited';
  readonly permissions: readonly string[];
  /** True for a store the partner built — access without a decision. */
  readonly createdByPartner: boolean;
  /** The partner's own store: there is nobody to take it away from them. */
  readonly partnerOwnsStore?: boolean;
  /** False for an approval from before there was a limit, or one paused since: it opens nothing. */
  readonly confirmed?: boolean;
  /** The reader works for this partner, so somebody else has to decide about it. */
  readonly readerWorksThere?: boolean;
  /** Custom pixels they added or changed: these go on running without them. */
  readonly pixels?: readonly { readonly id: string; readonly name: string; readonly connected: boolean }[];
  readonly requestedAt: string;
  readonly decidedAt: string | null;
  readonly revokedReason: string | null;
}

export interface PartnerSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly status: 'active' | 'suspended' | 'closed';
  readonly role: 'owner' | 'admin' | 'member';
  /** The organization it belongs to; null for one made before organizations were kept. */
  readonly organizationId: string | null;
  /** What this seat may open, decided by the server (§ authority-from-session). */
  readonly permissions?: readonly string[];
}

/** One store on an organization's list, for its own page. */
export interface PartnerStoreDetailDto {
  readonly storeId: string;
  readonly name: string;
  readonly handle: string;
  readonly type: string | null;
  readonly address: string;
  /** These three only for a store of their own. */
  readonly country: string | null;
  readonly email: string | null;
  readonly createdAt: string | null;
  readonly createdByPartner: boolean;
  readonly status: 'pending' | 'active' | 'paused' | 'revoked';
  readonly confirmed: boolean;
  readonly permissions: readonly string[];
  readonly requestedAt: string;
  readonly decidedAt: string | null;
  readonly mayEnter: boolean;
  readonly apps: readonly { readonly id: string; readonly name: string }[];
}

export interface PermissionDto {
  readonly key: string;
  readonly label: string;
  readonly description: string;
}

export interface PartnerStoreDto {
  readonly id: string;
  readonly storeId: string;
  /** Null when the store has been deleted out from under the link. */
  readonly storeName: string | null;
  readonly storeHandle: string | null;
  readonly status: 'pending' | 'active' | 'paused' | 'revoked';
  readonly accessLevel: 'full' | 'limited';
  readonly permissions: readonly string[];
  readonly createdByPartner: boolean;
  readonly confirmed?: boolean;
  readonly requestedAt: string;
  readonly decidedAt: string | null;
  readonly revokedReason: string | null;
}

export interface PartnerStaffDto {
  /** Who this is. Absent when the user row has gone; the id is shown then. */
  readonly email?: string | null;
  readonly name?: string | null;
  readonly id: string;
  readonly userId: string;
  readonly role: 'owner' | 'admin' | 'member';
  readonly status: 'active' | 'invited' | 'removed';
}

export interface AppScopeDto {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly family: string;
  readonly feature: string;
  readonly access: 'read' | 'write';
  readonly grants: readonly string[];
  readonly restricted: boolean;
}

export interface InstalledAppDto {
  readonly id: string;
  readonly appId: string;
  readonly appName: string;
  readonly appHandle: string;
  /** The APP's status, not the installation's — a suspension is platform-wide. */
  readonly appStatus: 'draft' | 'published' | 'suspended';
  readonly suspendedReason: string | null;
  /** A cleaned SVG, only ever drawn as a picture. */
  readonly navigationIcon: string | null;
  readonly status: 'installed' | 'uninstalled';
  readonly grantedScopes: readonly string[];
  /** Each granted scope resolved to what it actually opens. */
  readonly scopeDetail: readonly Omit<AppScopeDto, 'grants' | 'family'>[];
  readonly installedAt: string;
  readonly uninstalledAt: string | null;
}

export interface PartnerAppDto {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly status: 'draft' | 'published' | 'suspended';
  readonly distribution: 'public' | 'custom';
  readonly appUrl: string | null;
  readonly redirectUris: readonly string[];
  readonly requestedScopes: readonly string[];
  readonly clientId: string;
  readonly version: number;
}

/** One app, for whoever builds it. When its secret was made, never the secret. */
export interface AppDetailDto extends PartnerAppDto {
  readonly suspendedReason: string | null;
  readonly distributionChosen: boolean;
  readonly clientSecretAt: string | null;
  readonly installs: number;
  readonly versions: readonly AppVersionDetailDto[];
  readonly webhookApiVersions: readonly string[];
}

export interface AppVersionDetailDto extends AppVersionDto {
  /** What merchants install now. */
  readonly current: boolean;
  readonly appName: string | null;
  /** Null for a version a build server made, or one from before this was kept. */
  readonly createdBy: string | null;
  readonly releasedBy: string | null;
}

export interface AppConsentDto {
  readonly clientId: string;
  readonly appName: string;
  readonly appHandle: string;
  readonly appUrl: string | null;
  readonly redirectUri: string;
  readonly scopes: readonly {
    readonly key: string;
    readonly label: string;
    readonly description: string;
    readonly feature: string;
    readonly access: 'read' | 'write';
    readonly restricted: boolean;
  }[];
  readonly alreadyInstalled: boolean;
  /** Permissions the app asks for and the reader lacks, so they cannot say yes. */
  readonly rightsMissing: readonly string[];
  /** Carried through the screen untouched and handed back to the app. */
  readonly state: string | null;
  readonly codeChallenge: string | null;
  readonly codeChallengeMethod: string | null;
}

export interface PlatformAppDto {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly status: 'draft' | 'published' | 'suspended';
  readonly distribution: 'public' | 'custom';
  readonly partnerId: string;
  readonly requestedScopes: readonly string[];
  readonly suspendedReason: string | null;
  /** Stores currently running it — the blast radius of suspending it. */
  readonly installCount: number;
}

export interface ScopeReviewDto {
  readonly appId: string;
  readonly name: string;
  readonly handle: string;
  readonly status: string;
  readonly partnerId: string;
  readonly requested: readonly {
    readonly key: string;
    readonly label: string;
    readonly description: string;
    readonly restricted: boolean;
  }[];
  readonly decisions: readonly {
    readonly scope: string;
    readonly status: 'approved' | 'denied';
    readonly reason: string | null;
  }[];
}

export interface PlatformModuleStateDto {
  readonly moduleId: string;
  readonly label: string;
  readonly enabled: boolean;
  readonly disabledReason?: string | null;
  readonly description: string;
  readonly releaseState: ModuleReleaseState;
  readonly reason: string | null;
  readonly storeCount: number;
  /** False for a module the platform cannot run without; it is shown, never switched. */
  readonly switchable: boolean;
  /** False when nobody has ever set a release and the state is the default. */
  readonly decided: boolean;
  /** Moves with every change to the state or the list; sent back to detect a clash. */
  readonly version: number;
  readonly dependsOn: readonly string[];
  readonly requiredBy: readonly string[];
}

/** Who may use a module: nobody, the stores on its list, or every store. */
export type ModuleReleaseState = 'off' | 'selected' | 'public';

/** One store on a module's list, or one the operator may add to it. */
export interface PlatformStoreRef {
  readonly storeId: string;
  readonly name: string;
  readonly handle: string;
  /** Tells two stores of one name apart. The search finds stores by it too. */
  readonly organizationName?: string | null;
}

export interface MenuItemDto {
  readonly id: string;
  readonly title: string;
  readonly target:
    | 'home' | 'collection' | 'product' | 'page' | 'blog' | 'article' | 'policy' | 'content_type' | 'entry'
    | 'search' | 'http';
  readonly url: string;
  readonly subjectId: string | null;
  readonly children: readonly MenuItemDto[];
}

export interface MenuDto {
  readonly id: string;
  readonly title: string;
  readonly handle: string;
  readonly items: readonly MenuItemDto[];
  readonly version: number;
}

export interface MenuLinkTargetDto {
  readonly type: MenuItemDto['target'];
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly visible: boolean;
}

/** Where one item leads now, judged by the platform against the live record. */
export interface MenuLinkDto {
  readonly itemId: string;
  readonly state: 'ok' | 'unpublished' | 'deleted' | 'unavailable';
  readonly subjectTitle: string | null;
  readonly url: string;
}

export interface MenuDetailDto extends MenuDto {
  /** The two menus every theme names: fixed handle, never deleted. */
  readonly isDefault: boolean;
  readonly links: readonly MenuLinkDto[];
}

export interface BlogPostDto {
  readonly id: string;
  readonly blogId: string;
  readonly title: string;
  readonly handle: string;
  readonly body: string;
  readonly excerpt: string | null;
  readonly author: string | null;
  readonly status: 'draft' | 'published';
  readonly publishedAt: string | null;
  readonly version: number;
}

export interface AppHealthDto {
  readonly days: number;
  readonly total: number;
  readonly clientErrors: number;
  readonly serverErrors: number;
  readonly deprecatedCalls: number;
  readonly headline: string | null;
  readonly slowest: readonly { path: string; averageMs: number; calls: number }[];
  readonly deprecations: readonly { deprecation: string; calls: number }[];
  readonly recent: readonly {
    readonly type: string;
    readonly method: string;
    readonly path: string;
    readonly status: number;
    readonly durationMs: number;
    readonly deprecation: string | null;
    readonly at: string;
  }[];
}

export interface AppVersionDto {
  readonly id: string;
  readonly name: string;
  readonly message: string | null;
  readonly status: 'draft' | 'released';
  readonly scopes: readonly string[];
  readonly redirectUris: readonly string[];
  readonly appUrl: string | null;
  readonly webhookApiVersion: string;
  readonly releasedAt: string | null;
  readonly createdAt: string | null;
}

export interface ChargeAmountDto {
  readonly amount: string;
  readonly currency: string;
}

export interface AppChargeDto {
  readonly id: string;
  readonly appId: string;
  readonly kind: 'recurring' | 'usage' | 'one_time';
  readonly name: string;
  readonly status: 'pending' | 'active' | 'declined' | 'cancelled' | 'expired';
  readonly price: ChargeAmountDto;
  readonly interval: 'every_30_days' | 'annual' | null;
  readonly cappedAmount: ChargeAmountDto | null;
  readonly balanceUsed: ChargeAmountDto;
  readonly remaining: ChargeAmountDto | null;
  readonly due: ChargeAmountDto;
  readonly trialDays: number;
  readonly isTest: boolean;
  readonly version: number;
}

export interface FunctionPointDto {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  /** What happens when a deployed function breaks — see the declaration. */
  readonly onFailure: 'allow' | 'deny';
  readonly inputExample: string;
  readonly moduleId: string;
}

export interface FunctionDeploymentDto {
  readonly id: string;
  readonly point: string;
  readonly name: string;
  readonly status: 'active' | 'disabled';
  readonly disabledReason: string | null;
  readonly timeoutMs: number;
  readonly memoryPages: number;
  readonly sizeBytes: number;
}

/**
 * An order, as the list and detail screens read it.
 *
 * The money fields arrive as the wire's exact decimal STRING inside a MoneyDto
 * rather than a number — a total that has been through a float on the way to a
 * screen is one that can render a penny away from what was charged.
 */
export interface OrderLineDto {
  readonly id: string;
  readonly title: string;
  readonly sku: string | null;
  readonly quantity: number;
  /** What was agreed when the order was placed, not today's price. */
  readonly unitPrice: MoneyDto;
}

export interface OrderAddressDto {
  readonly name?: string | null;
  readonly line1?: string | null;
  readonly line2?: string | null;
  readonly city?: string | null;
  readonly postalCode?: string | null;
  readonly countryCode?: string | null;
  readonly phone?: string | null;
}

export interface OrderDto {
  readonly id: string;
  readonly reference: string;
  readonly email: string;
  readonly subtotal?: MoneyDto | null;
  /** What a code took off, and which code. Null on orders placed before both
   *  were recorded — a gap rather than a zero, and not backfilled. */
  readonly discountTotal?: MoneyDto | null;
  readonly discountCode?: string | null;
  readonly shippingTotal?: MoneyDto | null;
  readonly taxTotal?: MoneyDto | null;
  readonly total: MoneyDto;
  /** Null when nothing calculated tax, which is not the same as zero tax. */
  readonly taxSource?: string | null;
  readonly shippingAddress?: OrderAddressDto | null;
  readonly shippingName?: string | null;
  readonly paymentStatus: 'unpaid' | 'pending' | 'paid' | 'failed';
  readonly fulfilmentStatus: 'unfulfilled' | 'partial' | 'fulfilled' | 'cancelled';
  readonly placedAt: string | null;
}

/**
 * The store's own identity — the General settings screen's fields.
 *
 * `choices` travels with the values because the domain decides which zones,
 * languages and currencies this install offers, and a select built from a
 * second list in the browser would offer options the API refuses.
 */
export interface StoreAddressDto {
  readonly line1: string | null;
  readonly line2: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly postalCode: string | null;
  readonly countryCode: string | null;
}

export interface StoreProfileDto {
  readonly name: string;
  readonly contactEmail: string | null;
  readonly contactPhone: string | null;
  readonly timeZone: string;
  readonly defaultLocale: string;
  /**
   * Every language this store publishes in, the default first (**B51-004**).
   *
   * What the product Translations panel offers as targets, and what
   * `shop.enabled_locales` reports to a theme. A store that has never opened
   * the languages card answers with its default alone.
   */
  readonly locales: readonly string[];
  readonly baseCurrency: string;
  readonly organizationName: string;
  readonly address: StoreAddressDto;
  /** For a partner: where the store is written to is for its own people. */
  readonly emailLocked?: boolean;
  readonly choices: {
    readonly timeZones: readonly { value: string; label: string }[];
    readonly locales: readonly { value: string; label: string }[];
    readonly currencies: readonly { value: string; label: string }[];
    readonly countries: readonly { value: string; label: string }[];
  };
}

/** Somebody who works here and may read the store's messages. */
export interface NotificationPersonDto {
  readonly userId: string;
  /** Null for a partner, who is told names only. */
  readonly email: string | null;
  readonly name: string | null;
  /** Its holder confirmed the address. Without that it gets the platform's words only. */
  readonly confirmed: boolean;
}

/** The emails a store sends, and who gets them. */
export interface NotificationsDto {
  readonly notifications: readonly {
    readonly name: string;
    /** Null for one without a switch of its own. */
    readonly enabled: boolean | null;
    /** The store has worded it itself. */
    readonly changed: boolean;
  }[];
  readonly mainRecipient: { readonly email: string | null; readonly from: 'store' | 'owner'; readonly confirmed: boolean } | null;
  readonly recipients: readonly NotificationPersonDto[];
  /** Whether this person may choose who gets them. */
  readonly mayChoose: boolean;
  /** Who could be added; empty for somebody who may not. */
  readonly candidates: readonly NotificationPersonDto[];
  readonly maxRecipients: number;
}

export interface EmailPreviewDto {
  readonly subject: string;
  readonly html: string;
  /** What the platform took out, by the name of its tag. */
  readonly removed: readonly string[];
}

export interface EmailTemplateDto {
  readonly name: string;
  readonly subject: string;
  readonly body: string;
  readonly changed: boolean;
  /** Addresses told now that get the platform's words, whatever is written here. */
  readonly unconfirmed: readonly string[];
  readonly version: number;
  readonly values: readonly string[];
  readonly subjectValues: readonly string[];
  readonly preview: EmailPreviewDto | null;
}
