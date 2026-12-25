/**
 * composition-root.ts
 * Where the platform is assembled. Dependencies are wired explicitly rather than
 * by a DI container (ADR 0003): with a manifest registry already answering "what
 * modules exist", a second container answering "what providers exist" would be a
 * competing module system.
 *
 * Boot order matters and is enforced: discover manifests → validate capability
 * contracts → resolve dependencies → seal the registry → compose routes. A
 * module that fails validation stops the boot loudly (§31.7).
 * Layer: composition root.
 */

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { branding, loadPlatformConfig } from '@deservefirst/config';

import { authManifest } from './auth/auth.manifest';
import { appsManifest } from './apps/apps.manifest';
import { billingManifest } from './billing/billing.manifest';
import { resolveFromInstall } from './core/install-root';
import { storefrontManifest } from './storefront/storefront.manifest';
import {
  CONTENT_PREVIEW_PARAM,
  openContentPreview,
  signContentPreview,
  previewTargetFor,
  CLEARED_BY_EVENT,
  previewUrlFor,
  resolveCompatMap,
  storefrontOriginFor,
  surfaceFrom,
} from './storefront/domain';
import { STOREFRONT_EVENTS } from './storefront/events';
import type { StoreLanguages } from './storefront/domain';
import type { RedirectTargetLookup } from './storefront/application';
import type { StorefrontData } from './storefront/api/storefront-ports';
import { availableParallelism } from 'node:os';
import { RenderIsolation, type RenderWatch, type ThemeCheckJob } from './storefront/api';
import { ThemeInstallError } from './storefront/application';
import type { PreflightResult } from './storefront/domain';
import {
  RenderPool,
  newThemeId,
  renderThreadsFrom,
  packTheme,
  threadedThemeChecks,
  type InstallVerdict,
} from './storefront/infrastructure';
import { CATALOG_EVENTS } from './modules/catalog/events';
import { CONTENT_EVENTS } from './modules/content/events';
import {
  FilesystemThemeSource,
  ThemeWorkbench,
  FilesystemThemeVersionStore,
  MemoryPageCache,
  NodeDnsProbe,
  SqlDomainRepository,
  SqlDraftStore,
  sampleEntry,
  SqlEditorContent,
  SqlEditorResources,
  SqlMenuTargets,
  SqlMessageStatus,
  SqlSubscribers,
  SqlStorefrontCheckout,
  SqlStorefrontData,
  SqlStorefrontSubmissions,
  SqlStoreResolver,
  SqlThemeRepository,
  SqlUrlRedirects,
  ThemeFileUsageSource,
  BlogAddressMoves,
  EntryAddressMoves,
  SqlPreferences,
  SqlNotifications,
  SqlStorefrontAccess,
  SqlPixels,
  SqlVisitorPrivacy,
  storefrontCommentsFor,
} from './storefront/infrastructure';
import {
  AccessService,
  DomainService,
  EditorService,
  loadLinklists,
  PublishService,
  PixelService,
  PreferencesService,
  PrivacyService,
  RedirectService,
  translatedData,
  ThemeInstallService,
  ThemeSchemas,
  baseVersionOf,
  noticeRoom,
  sendContactNotice,
  forgetContactNotice,
  NotificationService,
  StoreEmailService,
  storeAddress,
} from './storefront/application';
import {
  EditorError,
  NEVER_OPENED,
  PublishError,
  TEMPLATE_MODULES,
  documentKindOf,
  readThemeJson,
  suffixOf,
  templatesInOrder,
} from './storefront/domain';
import {
  accessController,
  domainsController,
  editorController,
  messagesController,
  notificationsController,
  preferencesController,
  privacyController,
  redirectsController,
  StorefrontHandler,
  themeLibraryController,
} from './storefront/api';
import { functionsManifest } from './functions/functions.manifest';
import { FunctionRegistry } from './functions/application';
import { SqlDeploymentRepository } from './functions/infrastructure';
import { BillingService } from './billing/application';
import { SqlChargeRepository } from './billing/infrastructure';
import { billingController } from './billing/api';
import {
  Mailer,
  MailQueue,
  MailSealer,
  SqlMailMessageRepository,
  createMailTransport,
  mailConfigFromEnv,
  mailLanguage,
} from './core/mail';
import { loopbackAllowed } from './core/net';
import { platformManifest } from './core/platform.manifest';
import { AccessEvaluator, AuthService, DeviceService, MfaService, OrganizationSecurityService, PlatformTenancyService, VerificationService } from './auth/application';
import {
  SqlIdentityRepository,
  SqlLoginFlowRepository,
  SqlPlatformTenancyRepository,
  SqlSessionRepository,
  SqlSignupPolicyRepository,
  SqlVerificationTokenRepository,
  createAuthPorts,
  sealSessionId,
  syncSystemRoles,
  type SessionIdentity,
  SqlOrganizationSecurity,
} from './auth/infrastructure';
import {
  expiryFor, generateToken, hashPassword, hashToken, requiresApproval, TOKEN_TTL_SECONDS, verifyPassword,
} from './auth/domain';
import type { StoreProfile } from './auth/domain/store-profile';
import { fullName, isStoreGrantable, type FieldOwner, type OrganizationId, type RequestContext, type StoreId, type UserId } from '@deservefirst/contracts';
import { getRequestContext, jobContext, platformContext, requireStoreContext, storefrontContext, withRequestContext } from './core/tenant-context';
import {
  CacheService,
  cacheTags,
  DashboardService,
  composeApiRoutes,
  API_CONNECTIONS,
  API_LOCK_WAIT_SECONDS,
  createMysqlPool,
  RENDER_THREAD_CONNECTIONS,
  joinable,
  EntitlementsService,
  EventBus,
  CORE_HOOK_KEYS,
  HookManager,
  registerCoreHooks,
  type NavigationEntry,
  MemoryCacheStore,
  MemoryTokenBucketStore,
  type ModuleController,
  ModuleRegistry,
  ModuleStateService,
  MysqlExecutor,
  watchWrites,
  tellOnce,
  guardFor,
  isolationLog,
  RateLimiter,
  rateLimitBuckets,
  SettingsService,
  SqlWebhookDeliveryRepository,
  SqlWebhookSubscriptionRepository,
  AppNotices,
  WebhookDeliveryService,
  buildRouteRegistry,
  assertWebhookUrlValid,
  httpTransport,
  webhooksController,
  createToolkitPorts,
  parseEnabledLocales,
  SqlFieldDefinitionRepository,
  SqlFieldValueRepository,
  SqlTranslationRepository,
  redirectForRenameEvent,
  dialectFor,
  guardExecutor,
  type SqlDialect,
} from './core';
import { AccountService } from './auth/application/account-service';
import { StaffAccessService } from './auth/application/staff-access-service';
import { AccessReviewService } from './auth/application/access-review-service';
import { SqlAccessReview } from './auth/infrastructure/access-review.repository';
import { SqlAddressProof } from './auth/infrastructure/address-proof.repository';
import { SqlDeviceRecords } from './auth/infrastructure/device.repository';
import { endSessionsIn, signOutOfOrganization, endSessionsOf } from './auth/infrastructure/end-sessions';
import { SqlStaffAccessRepository } from './auth/infrastructure/staff-access.repository';
import { PartnerService } from './auth/application/partner-service';
import { nameAuthor } from './modules/content/infrastructure/sql-author-names';
import { LastingAccess } from './core/lasting-access';
import { StoreProvisioningService, makeOwner } from './auth/application/store-provisioning';
import { AUTH_EVENTS } from './auth/contracts';
import { SqlPartnerRepository } from './auth/infrastructure/partner.repository';
import { partnerController } from './auth/api/partner.controller';
import { storeProfileController } from './auth/api/store-profile.controller';
import { storeBrandController } from './auth/api/store-brand.controller';
import { businessEntityController } from './auth/api/business-entity.controller';
import { SqlStoreBrandRepository } from './auth/infrastructure/store-brand.repository';
import { ActivityLog, activityController } from './core/activity';
import { activitySourcesFrom } from './activity-sources';
import { PartnerSearchService } from './auth/application/partner-search';
import { developerPaths, moneyFromDecimalString, storePaths } from '@deservefirst/contracts';
import { SqlStoreProfileRepository } from './auth/infrastructure/store-profile.repository';
import { SqlOrganizationRepository } from './auth/infrastructure/organization.repository';
import { SqlInvitationRepository } from './auth/infrastructure/invitation.repository';
import { InvitationService } from './auth/application/invitation-service';
import { RoleService, type RoleRecords } from './auth/application/role-service';
import type { StaffRecords } from './auth/application/staff-ports';
import { JobRunner, runInStores, type StoreWork } from './core/jobs';
import type { QueryExecutor } from './core/list-engine';
import { SqlStaffRepository } from './auth/infrastructure/staff.repository';
import {
  AppRequestLogger,
  AppReviewService,
  AppVersionService,
  AutomationService,
  AppService,
  AppSuspensionService,
  type ScopeCatalogEntry,
} from './apps/application';
import { SqlAppRepository } from './apps/infrastructure';
import { currentVersion } from './apps/domain';
import { appMonitoringController, appsController, partnerAppsController } from './apps/api';
import { distributionController } from './modules/distribution/api';
import { PartnerLeadService } from './modules/distribution/application';
import { SqlPartnerLeadRepository } from './modules/distribution/infrastructure';
import { partnerNoticesController } from './auth/api/partner-notices.controller';
import { PartnerNoticeService } from './auth/application/partner-notices';
import { catalogController } from './modules/catalog/api/catalog.controller';
import { catalogMetrics } from './modules/catalog/api/catalog.metrics';
import { contentMetrics } from './modules/content/api/content.metrics';
import { isolationFindings } from './core/platform/isolation-findings';
import { setupSteps } from './core/platform/setup-guide';
import { customersMetrics } from './modules/customers/api/customers.metrics';
import { inventoryMetrics } from './modules/inventory/api/inventory.metrics';
import { ordersMetrics } from './modules/orders/api/orders.metrics';
import { contentController } from './modules/content/api/content.controller';
import { commentController } from './modules/content/api/comment.controller';
import { CommentService } from './modules/content/application/comment-service';
import { LocalSpamCheck } from './modules/content/application/spam-check';
import { customersController } from './modules/customers/api/customers.controller';
import { inventoryController } from './modules/inventory/api/inventory.controller';
import { ordersController } from './modules/orders/api/orders.controller';
import { deliveryController } from './modules/delivery/api';
import { paymentsController } from './modules/payments/api';
import { SqlOfflineRateRepository } from './modules/delivery/infrastructure';
import { SqlOfflineMethodRepository } from './modules/payments/infrastructure';
import { catalogManifest } from './modules/catalog/catalog.manifest';
import { customersManifest } from './modules/customers/customers.manifest';
import { CompanyService, CustomerService, SegmentService } from './modules/customers/application';
import { SqlCheckoutRepository } from './modules/checkout/infrastructure';
import { SqlOrderRepository } from './modules/orders/infrastructure';
import {
  CustomerRepositoryImpl,
  SqlCompanyRepository,
  SqlSegmentRepository,
} from './modules/customers/infrastructure';
import { contentManifest } from './modules/content/content.manifest';
import {
  CustomFieldService,
  RecordFields,
  ShopFields,
  EntryImportService,
  EntryPageService,
  MetaobjectService,
  NO_EXTRAS,
  PageService,
  PolicyService,
  MenuService,
  BlogPostService,
  BlogService,
} from './modules/content/application';
import {
  SqlBlogPostRepository,
  SqlBlogRepository,
  SqlBlogPostAddresses,
  SqlBlogPostRevisions,
  SqlEntryRevisions,
  SqlHeldFieldValues,
  SqlFieldErasures,
  SqlPageAddresses,
  SqlRecordLabels,
  type FilesByName,
  openEntryFile,
  SqlEntryFileNames,
  SqlEntryImports,
  SqlBlogPostTags,
  SqlEarlierHandles,
  SqlDefinitionRepository,
  SqlEntryRepository,
  SqlFieldIndex,
  SqlFieldLists,
  SqlMenuRepository,
  SqlPageHistoryRepository,
  SqlPageRepository,
  SqlPageRevisionRepository,
  SqlPolicyRepository,
  SqlCommentContext,
  SqlCommentPolicy,
  SqlCommentRepository,
  commentIpHasher,
} from './modules/content/infrastructure';
import { inventoryManifest } from './modules/inventory/inventory.manifest';
import {
  InventoryService,
  PurchaseOrderService,
  TransferService,
} from './modules/inventory/application';
import {
  SqlAdjustmentRepository,
  SqlLevelRepository,
  SqlLocationRepository,
  SqlPurchaseOrderRepository,
  SqlTransferRepository,
} from './modules/inventory/infrastructure';
import { ordersManifest } from './modules/orders/orders.manifest';
import { paymentsManifest } from './modules/payments/payments.manifest';
import { deliveryManifest } from './modules/delivery/delivery.manifest';
import { distributionManifest } from './modules/distribution/distribution.manifest';
import type { StorageProvider } from './core/adapters';
import type { PartnerModuleController } from './core/http/controller';
import type { ListRefinements } from './core/http/generic-list';
import type { CatalogService as CatalogServiceType } from './modules/catalogs/application';
import { catalogsManifest } from './modules/catalogs/catalogs.manifest';
import { adsManifest } from './modules/ads/ads.manifest';
import { discountsManifest } from './modules/discounts/discounts.manifest';
import { discountsController } from './modules/discounts/api/discounts.controller';
import { DiscountService } from './modules/discounts/application';
import { parseListQuery } from '@deservefirst/contracts';
import { SqlDiscountRepository } from './modules/discounts/infrastructure';
import { giftCardsManifest } from './modules/gift-cards/gift-cards.manifest';
import { giftCardsController } from './modules/gift-cards/api/gift-cards.controller';
import { GiftCardService } from './modules/gift-cards/application';
import { SqlGiftCardRepository } from './modules/gift-cards/infrastructure';
import { adsController } from './modules/ads/api/ads.controller';
import { AdCampaignService } from './modules/ads/application';
import { SqlAdCampaignRepository } from './modules/ads/infrastructure';
import { catalogAdoptionController, catalogsController } from './modules/catalogs/api';
import { CatalogAdoptionService, CatalogService } from './modules/catalogs/application';
import { col, compare, now, Query } from './core/query';
import {
  SqlCatalogAdoptionRepository,
  SqlCatalogItemRepository,
  SqlCatalogRepository,
} from './modules/catalogs/infrastructure';
import { SqlSeoRepository } from './modules/content/infrastructure';
import { developerManifest } from './modules/developer/developer.manifest';
import { filesManifest } from './modules/files/files.manifest';
import { filesController } from './modules/files/api';
import {
  CleaningLine,
  DrawingLine,
  FileDelivery,
  MAX_LEFT_BEHIND,
  FileService,
  FolderService,
  createServingGate,
  cleanStored,
  withCurrentVersions,
  withPictureSizes,
  withoutDeletedPictures,
  type UsageSource,
} from './modules/files/application';
import { cleanSvg } from './modules/files/domain/svg';
import { DEFAULT_MAX_VIDEO_BYTES, MAX_FILE_BYTES, TYPES_TO_CLEAN, type StoredFile } from './modules/files/domain';
import { SqlListViews } from './core/list-views';
import { publicFileUrl, storageConfigFromEnv, type StorageConfig } from './modules/files/config';
import {
  LocalStorageProvider,
  S3StorageProvider,
  DiskSpool,
  PREFERENCES_USAGE,
  SHOP_USAGE,
  SqlFileUsageSource,
  SqlFileRepository,
  SqlFolderRepository,
  createImageEngine,
  createStorageProvider,
  registerStorageProvider,
  usageSpecsFrom,
  waitsForCleaning,
} from './modules/files/infrastructure';
import { checkoutManifest } from './modules/checkout/checkout.manifest';
import { RequestService } from './modules/orders/application';
import { SqlRequestRepository } from './modules/orders/infrastructure';
import {
  CollectionService,
  ProductImportService,
  ProductService,
} from './modules/catalog/application';
import {
  ProductHistoryRepository,
  ProductImageWriter,
  ProductMetafieldWriter,
} from './modules/catalog/infrastructure';
import { CollectionRepositoryImpl, ProductRepositoryImpl } from './modules/catalog/infrastructure';

/** Types with pages the admin's menu names; the rest are behind "All content types". */
const TYPES_IN_MENU = 10;

/**
 * What each declared job actually does.
 *
 * A lookup rather than a field on the declaration, because a manifest is data
 * — it must stay serialisable and free of imports — while the work needs the
 * services. Keyed by the declared key, so the two cannot drift without the
 * boot check above noticing.
 */
const JOB_WORK: Readonly<
  Record<
    string,
    (deps: {
      executor: QueryExecutor;
      /** The adapter, so a job does not hand-build one and pick a dialect. */
      query: Query;
      pageService: PageService;
      blogPostService: BlogPostService;
      metaobjectService: MetaobjectService;
      entryAddressMoves: EntryAddressMoves;
      entryImports: EntryImportService;
      fieldIndex: SqlFieldIndex;
      removeLeftBehind: () => Promise<unknown>;
      cleanStoredFiles: () => Promise<unknown>;
    }) => StoreWork
  >
> = {
  'content.publish-scheduled': ({ query, pageService }) => ({
    /**
     * Which stores have something due, asked once across the platform.
     *
     * The alternative — walking every store on every tick — is a query per
     * store per minute for a platform where almost no store has anything
     * scheduled. `scope: 'none'` says it is platform-wide on purpose; the
     * tenant arrives in `run`, which `runInStores` calls inside the store.
     */
    due: () =>
      query
        .table<{ store_id: string }>('pages', { scope: 'none' })
        .distinct()
        .select('store_id')
        .whereNull('deleted_at')
        .where('status', 'draft')
        .whereNotNull('scheduled_at')
        .where('scheduled_at', '<=', new Date())
        .get(),
    run: () => pageService.publishDue(),
  }),
  /** The same two steps for entries of content types. */
  'content.announce-scheduled-entries': ({ query, metaobjectService }) => ({
    due: () =>
      query
        .table<{ store_id: string }>('metaobject_entries', { scope: 'none' })
        .distinct()
        .select('store_id')
        .whereNull('deleted_at')
        .where('status', 'published')
        .whereNull('announced_at')
        .whereNotNull('published_at')
        .where('published_at', '<=', new Date())
        .get(),
    run: () => metaobjectService.announceDue(),
  }),
  'content.finish-imports': ({ query, entryImports }) => ({
    due: () =>
      query
        .table<{ store_id: string }>('content_imports', { scope: 'none' })
        .distinct()
        .select('store_id')
        .whereNull('finished_at')
        .whereNull('deleted_at')
        .where('updated_at', '<', new Date(Date.now() - 60_000))
        .get(),
    run: () => entryImports.resume(),
  }),
  /** The redirects of a renamed content type that did not fit in its save. */
  'content.move-addresses': ({ query, entryAddressMoves }) => ({
    due: () =>
      query
        .table<{ store_id: string }>('content_address_moves', { scope: 'none' })
        .distinct()
        .select('store_id')
        .whereNull('finished_at')
        .get(),
    run: () => entryAddressMoves.work(requireStoreContext('content.move-addresses').storeId as string),
  }),
  /** Bytes of deleted files that storage refused to remove at the time. */
  'files.remove-left-behind': ({ query, removeLeftBehind }) => ({
    due: () =>
      query
        .table<{ store_id: string }>('files', { scope: 'none' })
        .distinct()
        .select('store_id')
        .whereNotNull('deleted_at')
        .where('status', '<>', 'removed')
        .get(),
    run: removeLeftBehind,
  }),
  /** Files uploaded before uploads were cleaned of positions and camera details. */
  'files.clean-stored': ({ query, cleanStoredFiles }) => ({
    due: () =>
      query
        .table<{ store_id: string }>('files', { scope: 'none' })
        .distinct()
        .select('store_id')
        .whereNull('deleted_at')
        .whereIn('mime_type', [...TYPES_TO_CLEAN])
        .whereCondition(waitsForCleaning())
        .get(),
    run: cleanStoredFiles,
  }),
  /** The same two steps for posts whose own date has arrived. */
  'content.announce-scheduled-posts': ({ query, blogPostService }) => ({
    due: () =>
      query
        .table<{ store_id: string }>('blog_posts', { scope: 'none' })
        .distinct()
        .select('store_id')
        .whereNull('deleted_at')
        .where('status', 'published')
        .whereNull('announced_at')
        .whereNotNull('published_at')
        .where('published_at', '<=', new Date())
        .get(),
    run: () => blogPostService.announceDue(),
  }),
  'content.index-build': ({ fieldIndex }) => ({ due: () => fieldIndex.due(), run: () => fieldIndex.build() }),
};

export interface Platform {
  readonly registry: ModuleRegistry;
  /** Lists the generic reader cannot narrow by itself. */
  readonly listRefinements: ListRefinements;
  /**
   * Object storage, already chosen. Exposed so the transport can serve a file's
   * bytes; nothing else should reach past it to a bucket.
   */
  readonly storage: {
    readonly provider: StorageProvider;
    /** Answers the public file route. */
    readonly delivery: FileDelivery;
    readonly config: StorageConfig;
  };
  /** The catalogs one organisation offers. */
  readonly catalogsFor: (organizationId: string) => CatalogServiceType;
  /** Module controllers that own an ORGANISATION's data rather than a store's. */
  readonly partnerControllers: readonly PartnerModuleController[];
  /** What the partner top bar finds — stores, apps and catalogs this seat sees. */
  readonly partnerSearch: PartnerSearchService;
  /** The organisation as its own settings screen reads it. */
  readonly organizations: SqlOrganizationRepository;
  /** A person's own name and language. */
  readonly account: AccountService;
  readonly devices: DeviceService;
  readonly invitations: InvitationService;
  /** Who works here, in which stores, as what. */
  readonly staffAccess: StaffAccessService;
  /** What waits for its owner after an unconfirmed account was kept. */
  readonly accessReview: AccessReviewService;
  readonly roles: RoleService;
  /** The scheduler. Registered at build, started by the transport. */
  readonly jobs: JobRunner;
  /** Campaign requests: the operator's queue, and the decision. */
  readonly adCampaigns: SqlAdCampaignRepository;
  readonly ads: AdCampaignService;
  /** Partners' leads: the operator's list, and the answer. */
  readonly partnerLeads: PartnerLeadService;
  /** The public storefront, ready to answer a request on a store host. */
  readonly storefront: StorefrontHandler;
  readonly dialect: SqlDialect;
  readonly executor: MysqlExecutor;
  readonly cache: CacheService;
  readonly events: EventBus;
  /** The hook engine (§4.11) — extension points, tier-checked. */
  readonly hooks: HookManager;
  readonly rateLimiter: RateLimiter;
  readonly entitlements: EntitlementsService;
  readonly access: AccessEvaluator;
  /** The platform admin's controls, and where each setting's value comes from. */
  readonly moduleState: ModuleStateService;
  readonly settings: SettingsService;
  /** Home and the other slots, composed from what the modules contribute. */
  readonly dashboard: DashboardService;
  readonly webhooks: WebhookDeliveryService;
  readonly appNotices: AppNotices;
  /** What somebody holds, with the narrower permissions their broad ones include. */
  withImplied(held: readonly string[]): readonly string[];
  /**
   * Sends what is due, across every store.
   *
   * Runs in a PLATFORM-scoped context, which is the escape hatch the tenant
   * guard already defines for exactly this: background work that legitimately
   * spans tenants (§14.2). Wrapping it here rather than loosening the guard
   * keeps the rule intact and makes the one place that crosses stores visible.
   */
  drainWebhooks(limit?: number): Promise<{ attempted: number; delivered: number; dead: number }>;
  readonly webhookSubscriptions: SqlWebhookSubscriptionRepository;
  readonly webhookDeliveries: SqlWebhookDeliveryRepository;
  readonly identity: SqlIdentityRepository;
  readonly mailer: Mailer;
  /** What became of each email, for operators. */
  readonly mailMessages: SqlMailMessageRepository;
  readonly verification: VerificationService;
  /** Behind the link that confirms a store's address. */
  storeEmailFor(storeId: string): StoreEmailService;
  readonly mfa: MfaService;
  /** Making a store — the thing `stores.create` has always described. */
  readonly storeProvisioning: StoreProvisioningService;
  /** Every store and person, and an operator's power to suspend either. */
  readonly tenancy: PlatformTenancyService;
  /** Who may create an account: anyone, or invited people. */
  readonly signupPolicy: SqlSignupPolicyRepository;
  /** What an organization asks of whoever comes in, judged on every request. */
  readonly organizationSecurity: OrganizationSecurityService;
  /** Partners, their staff, and their grants into client stores. */
  readonly partners: PartnerService;
  /** Third-party apps: registry, install lifecycle and token resolution. */
  readonly apps: AppService;
  /** Scope review, an operator's use case with an operator's permission. */
  readonly appReview: AppReviewService;
  /** Stopping an app across every store it is installed on. */
  readonly appSuspension: AppSuspensionService;
  /** Direct registry reads for the operator's list. */
  readonly appRegistry: SqlAppRepository;
  /** Buffered request logging for apps — see the note on the hot path. */
  readonly appRequestLogger: AppRequestLogger;
  /** Drafting and releasing app versions. */
  readonly appVersions: AppVersionService;
  /** CI tokens: deploy-only, and never able to read store data. */
  readonly automation: AutomationService;
  /** How apps charge merchants. */
  readonly billing: BillingService;
  /** Deployed WebAssembly, and the tier that runs it (§22.3). */
  readonly functions: FunctionRegistry;
  /** Every app scope the installed modules declare (§23.2). */
  scopeCatalog(): readonly ScopeCatalogEntry[];
  readonly auth: AuthService;
  /**
   * Turns a session id into who the caller is and what they may do.
   *
   * Permissions are read per request rather than cached in the cookie, so
   * revoking a role or a session takes effect on the next call rather than when
   * a token happens to expire.
   */
  resolveSession(sessionId: string): Promise<SessionIdentity | null>;
  sealSession(sessionId: string): string;
  /**
   * The secret sessions are sealed with.
   *
   * On the platform so the transport opens cookies with the same value that
   * sealed them — see `resolveSessionSecret`.
   */
  readonly sessionSecret: string;
  storesFor(
    userId: string,
  ): Promise<
    readonly { id: string; handle: string; name: string; status: string; timeZone: string }[]
  >;
  /** The first of a person's stores that lets them open another, or null. */
  /** Where a store's own site answers. */
  storefrontOriginOf(handle: string): string;
  opensStoresFrom(
    context: RequestContext,
  ): Promise<{ readonly handle: string; readonly organizationId: string } | null>;
  readonly products: ProductRepositoryImpl;
  /** Built per request: the service is scoped to whichever store is active. */
  productServiceFor(storeId: string): ProductService;
  requestServiceFor(storeId: string): RequestService;
  collectionServiceFor(storeId: string): CollectionService;
  customerServiceFor(storeId: string): CustomerService;
  /**
   * Inventory has no per-store constructor argument: every one of its queries
   * reads the active store from the request context, so a service built once is
   * already scoped. The others take a storeId only because they predate that.
   */
  readonly inventory: InventoryService;
  readonly pages: PageService;
  readonly metaobjects: MetaobjectService;
  readonly purchaseOrders: PurchaseOrderService;
  readonly transfers: TransferService;
  /** Each module's HTTP surface, registered by the transport in one loop. */
  readonly controllers: readonly ModuleController[];
  readonly routes: ReturnType<typeof buildRouteRegistry>;
  /** The threads themes are rendered on. Started by the transport, like the jobs. */
  readonly rendering: { start(): Promise<void>; stop(): Promise<void> };
  /** What a render thread answers when it is asked to check a theme. */
  checkTheme(job: ThemeCheckJob): Promise<InstallVerdict | PreflightResult>;
  /** Reads a store again on a render thread, which hears of no change itself. */
  forgetForRendering(storeId: string): Promise<void>;
  /** Begins no other job and no other email. Resolves when those under way have ended. */
  finishWork(): Promise<void>;
  shutdown(): Promise<void>;
}

/** How exact "last seen" is, in the list of devices somebody is signed in on. */
const SEEN_EVERY_MS = 5 * 60_000;

export interface BootstrapOptions {
  /**
   * Modules to leave out, by id, as if this install did not ship them.
   *
   * The registry still validates what remains, so leaving out something another
   * module requires refuses to boot.
   */
  readonly without?: readonly string[];
  /** Set by a render thread, which must not start threads of its own. */
  readonly renderWatch?: RenderWatch;
}

export async function bootstrap(options: BootstrapOptions = {}): Promise<Platform> {
  const config = loadPlatformConfig();

  // 1. Discover and validate. Registration throws on an invalid manifest, and
  //    sealing throws on an unmet required dependency or a route collision.
  const registry = new ModuleRegistry(options.without);
  // Core's own entities and permissions, declared like a module's so the schema
  // builder and the permission catalogue see them the same way.
  registry.register(platformManifest);
  registry.register(authManifest);
  registry.register(catalogManifest);
  registry.register(customersManifest);
  registry.register(ordersManifest);
  registry.register(paymentsManifest);
  registry.register(deliveryManifest);
  registry.register(distributionManifest);
  registry.register(filesManifest);
  registry.register(developerManifest);
  registry.register(catalogsManifest);
  registry.register(adsManifest);
  registry.register(discountsManifest);
  registry.register(giftCardsManifest);
  registry.register(checkoutManifest);
  registry.register(contentManifest);
  registry.register(inventoryManifest);
  registry.register(appsManifest);
  registry.register(billingManifest);
  registry.register(storefrontManifest);
  registry.register(functionsManifest);
  registry.seal();

  // 2. Database. The dialect follows the URL scheme, so moving to Postgres is a
  //    configuration change (ADR 0002).
  const dialectName = config.database.url.startsWith('postgres') ? 'postgres' : 'mysql';
  const dialect = dialectFor(dialectName);
  const pool = await createMysqlPool(
    config.database.url,
    options.renderWatch ? RENDER_THREAD_CONNECTIONS : API_CONNECTIONS,
    API_LOCK_WAIT_SECONDS,
  );

  // 3. Every statement passes the guard. Applied at the executor so no
  //    repository can bypass it; enforcing only where the database cannot.
  const production = config.env === 'production';
  const guard = guardFor({
    production,
    dialect,
    storeScopedTables: registry.storeScopedTables(),
    onViolation: isolationLog(production ? { keep: isolationFindings(pool, dialect) } : {}),
  });
  /**
   * Every write is also told to the public site, which forgets what it kept of
   * the store that changed. Here and nowhere else: a page can show a product
   * through a menu, a setting or a list, so the question is never which event
   * to subscribe to. What is exempt, and why, is `domain/public-writes.ts`.
   */
  let publicSite: StorefrontHandler | null = null;
  const writes = tellOnce((write) => publicSite?.wrote(write, getRequestContext()?.storeId ?? null));
  const executor = joinable(watchWrites(guardExecutor(new MysqlExecutor({ pool }), guard), writes.told));

  /**
   * The Query Adapter (ADR 0007 / §4.10).
   *
   * Built on the GUARDED executor, deliberately: the adapter is a better way to
   * write statements, not a way around the tenant boundary. It is handed the
   * same scoped-table lists the guard and the registry already agree on, so
   * "which tables are tenanted" has one answer rather than three.
   */
  const query = new Query(executor, dialect, {
    storeScopedTables: registry.storeScopedTables(),
    organizationScopedTables: registry.organizationScopedTables(),
  });

  /**
   * One store's row, for the handful of wiring reads that need a handle or a
   * currency before any service exists to ask.
   *
   * `scope: 'none'` because `stores` is the table that DEFINES a store rather
   * than one scoped by it — the id IS the predicate, the same argument the
   * storefront resolver and the setup guide make.
   */
  const storeRow = async <TRow extends Record<string, unknown>>(
    storeId: string,
    ...columns: readonly string[]
  ): Promise<TRow | null> =>
    query
      .table<TRow>('stores', { scope: 'none' })
      .select(...columns)
      .where('id', storeId)
      .first();

  /**
   * The same answer for a service that was built once (**B53-005**).
   *
   * `makeProductService` and `makeCollectionService` are factories and capture
   * their store id; `PageService` and `BlogPostService` are single instances
   * and run inside whichever request context is current. Reading the store from
   * the context here is the only correct answer for them — a captured id would
   * serve whichever store happened to boot the process.
   */
  const localesHere = async (): Promise<readonly string[]> =>
    localesOf(requireStoreContext('platform.locales').storeId as string);

  /**
   * Object storage, chosen by configuration rather than by code.
   *
   * Both providers this install ships are registered here and
   * `STORAGE_PROVIDER` picks. Nothing downstream —
   * not the service, not a controller, and certainly not a screen — learns
   * which one answered (§4.6). An unknown name fails HERE, at boot, rather than
   * on the first merchant upload.
   */
  const storageConfig = storageConfigFromEnv();
  registerStorageProvider('local', (storage) =>
    new LocalStorageProvider(storage, resolveSessionSecret(config.env)),
  );
  registerStorageProvider('s3', (config) => new S3StorageProvider(config));
  const storageProvider = createStorageProvider(storageConfig);
  /** Pass the file's `contentVersion` too: without it the address is not cached for long. */
  const storageUrlFor = (storeId: string, key: string, version?: string | null): string =>
    publicFileUrl(storageConfig, storeId, key, version);
  /** Filled once the modules and the theme store exist; read per request. */
  const fileUsageSources: UsageSource[] = [];
  const uploadLimits = {
    maxBytes: MAX_FILE_BYTES,
    maxVideoBytes: storageConfig.maxVideoBytes ?? DEFAULT_MAX_VIDEO_BYTES,
  };
  const uploadSpool = new DiskSpool(storageConfig.spoolDir!);
  const drawings = new DrawingLine();
  /** What the public file route remembers about a store. */
  const servedKey = (storeId: string) => cache.keyFor(storeId as StoreId, 'files-served');
  /** How people saved their lists, for whichever module the list is of. */
  const listViews = new SqlListViews(executor, dialect);
  const makeFileService = (storeId: string): FileService =>
    new FileService(
      storeId as StoreId,
      new SqlFileRepository(executor, storeId, dialect),
      storageProvider,
      storageUrlFor,
      {
        usage: fileUsageSources,
        quota: async () => storageConfig.quotaBytes ?? null,
        limits: uploadLimits,
        spool: uploadSpool,
        drawings,
        leftBehind: {
          forgetServed: (id) => cache.forget([servedKey(id)]),
          // eslint-disable-next-line no-console
          warn: (message, error) => console.warn(message, error),
        },
        emit: async (type, payload) => {
          await events.emit(type, payload as never);
        },
      },
    );

  /**
   * Every platform-managed role gains whatever the installed modules declare.
   *
   * Here, immediately after sealing, because this is the first moment the
   * platform knows the full permission catalogue. A role's permissions are a
   * stored list written when the role was created, so without this a store that
   * existed before a module was installed can never open it — which is exactly
   * how a seeded store's owner ended up unable to read the media library the
   * day the files module landed.
   *
   * Additive, and system roles only: a merchant who edited a role meant it.
   */
  const roleSync = await syncSystemRoles(
    executor,
    registry.permissions().map((entry) => entry.item),
    dialect,
  );
  if (roleSync.rolesUpdated > 0) {
    console.info(
      `[Auth] granted ${roleSync.permissionsGranted.join(', ')} to ` +
        `${roleSync.rolesUpdated} platform-managed role(s)`,
    );
  }

  // 4. Core services.
  const cache = new CacheService(new MemoryCacheStore());
  const events = new EventBus((error, context) => {
    // eslint-disable-next-line no-console
    console.error(`[events] ${context.moduleId} failed on ${context.eventType}`, error);
  });
  for (const entry of registry.events()) {
    if (entry.item.direction === 'emits') {
      events.declareEmitter(entry.moduleId, entry.item.type);
    }
  }

  /**
   * The hook engine (**B-HOOK-001** / §4.11).
   *
   * Built beside the event bus and deliberately not merged with it, for the
   * reason the bus's own header gives: an event is a past-tense fact that
   * subscribers react to, and a hook is an extension point that transforms a
   * value on the way through. Merging them would let a webhook subscriber
   * rewrite a menu, and would leave no place to check a tier.
   *
   * The tier port is the module registry itself rather than a list kept here.
   * "Which modules are first-party" is a fact about the running platform, and a
   * second copy of it would answer differently the first time a module was
   * added. §4.11.2 turns on this answer being right.
   */
  const hooks = new HookManager(
    { isPlatformModule: (moduleId) => moduleId === 'core' || registry.has(moduleId) },
    (error, context) => {
      // eslint-disable-next-line no-console
      console.error(`[hooks] ${context.moduleId} failed on ${context.key}`, error);
    },
  );
  for (const declaration of CORE_HOOK_KEYS) hooks.declare(declaration);
  registerCoreHooks(hooks);

  const rateLimiter = new RateLimiter(new MemoryTokenBucketStore());
  /** One mail to an address, counted by a hash of it: 0 when it may go, else the seconds to wait. */
  const mailWait = async (purpose: string, email: string): Promise<number> => {
    const { allowed, retryAfterSeconds } = await rateLimiter.check(
      `mail:${purpose}:${createHash('sha256').update(email).digest('hex')}`,
      rateLimitBuckets.mailPerRecipient,
    );
    return allowed ? 0 : retryAfterSeconds;
  };

  const entitlements = new EntitlementsService(
    {
      // Until billing exists, every registered module is entitled. This is a
      // stub with a known shape, not a permanent decision.
      load: async (storeId) => ({
        storeId,
        planKey: 'development',
        enabledModules: registry.enabled().map((entry) => entry.manifest.id),
        limits: [],
      }),
    },
    cache,
    {
      reserved: async () => 0,
      reserve: async () => {},
      consume: async () => {},
      release: async () => {},
    },
  );

  /** Declared defaults from every manifest — the bottom of the settings chain. */
  const settingDefaults = new Map(
    registry.settings().map((entry) => [entry.item.key, entry.item.defaultValue]),
  );

  const moduleState = new ModuleStateService({
    executor,
    dialect,
    cache,
    known: () => registry.all().map((entry) => entry.manifest.id),
    initial: (moduleId) => registry.get(moduleId)?.manifest.initialRelease,
    requires: (moduleId) =>
      (registry.get(moduleId)?.manifest.dependsOn ?? [])
        .filter((dependency) => dependency.type === 'required')
        .map((dependency) => dependency.module),
  });

  /**
   * Which areas one store's storefront has: the module loaded, and nobody
   * turned it off for this store or for the platform.
   */
  const storefrontSurfaceFor = (storeId: string) =>
    surfaceFrom(
      async (moduleId) =>
        (registry.get(moduleId)?.enabled ?? false) &&
        moduleState.isEnabledForStore(storeId as never, moduleId),
    );

  const settings = new SettingsService({
    executor,
    dialect,
    defaults: () => settingDefaults,
  });

  /**
   * The three gates, in the order the evaluator applies them.
   *
   * `isModuleEnabledGlobally` was the registry's boot health — whether the
   * module loaded — which is a different question from whether an operator wants
   * it running. Both matter, so both are asked: a module that failed its
   * capability contract is unavailable, and so is one a platform admin turned
   * off. Boot health is checked synchronously here; the operator's decision is
   * the cached lookup, and the evaluator's own ordering keeps it ahead of any
   * store setting.
   */
  const tenancyRecords = new SqlPlatformTenancyRepository(query);
  const isStoreSuspended = async (storeId: string) =>
    (await tenancyRecords.storeStatus(storeId)) === 'paused';

  const access = new AccessEvaluator({
    isStoreSuspended,
    isModuleEnabledGlobally: async (moduleId) =>
      // Two different questions, both platform-wide: did it load, and does the
      // operator permit it. Asking only the first made an incident kill switch
      // surface as "not enabled for this store", which sends support to a store
      // screen that cannot fix it.
      (registry.get(moduleId)?.enabled ?? false) &&
      (await moduleState.isEnabledPlatformWide(moduleId)),
    isModuleEnabledForStore: async (storeId, moduleId) =>
      moduleState.isEnabledForStore(storeId as never, moduleId),
    isEntitled: async (storeId, moduleId) => entitlements.isModuleEnabled(storeId, moduleId),
    permissionRequiresApproval: (permission) => requiresApproval(permission),
    supportSessionValid: async () => true,
  });

  const identity = new SqlIdentityRepository(executor, dialect);

  /** What cleaning a store's stored files needs: for the job, and for a file somebody asks for. */
  const cleaningFor = (storeId: string) => ({
    storeId: storeId as StoreId,
    files: new SqlFileRepository(executor, storeId, dialect),
    storage: storageProvider,
    spool: uploadSpool,
    // eslint-disable-next-line no-console
    warn: (message: string, error?: unknown) => console.warn(message, ...(error === undefined ? [] : [error])),
    stopping: () => jobs.stopping,
  });
  const cleaningLine = new CleaningLine(cleaningFor);

  /** The public file route, and the one place that decides whether it answers. */
  const fileDelivery = new FileDelivery(
    storageProvider,
    createImageEngine(),
    (storeId, key) => new SqlFileRepository(executor, storeId, dialect).getByAddress(key),
    createServingGate({
      enabledPlatformWide: () => moduleState.isEnabledPlatformWide('files'),
      enabledForStore: (storeId) => moduleState.isEnabledForStore(storeId as StoreId, 'files'),
      storeStatus: async (storeId) => {
        const row = await new Query(executor, dialect, { storeScopedTables: [] })
          .table<{ status: string }>('stores', { scope: 'none' })
          .select('status')
          .where('id', storeId)
          .whereNull('deleted_at')
          .first();
        return row ? String(row.status) : null;
      },
      leftBehind: async (storeId) => {
        const files = await new SqlFileRepository(executor, storeId, dialect).leftBehind(MAX_LEFT_BEHIND + 1);
        return files.length > MAX_LEFT_BEHIND ? null : files.map((file) => file.storageKey);
      },
      isLeftBehind: (storeId, key) => new SqlFileRepository(executor, storeId, dialect).isLeftBehind(key),
      remember: (storeId, ttlSeconds, compute) =>
        cache.wrap(
          servedKey(storeId),
          { ttlSeconds, tags: [cacheTags.settings(storeId as StoreId)] },
          compute,
        ),
    }),
    (storeId, key) => cleaningLine.ask(storeId, key),
  );

  /**
   * The scope vocabulary, read off the manifests every time.
   *
   * Not captured at boot: `full` and `read_*` have to mean what the installed
   * modules say TODAY, and a snapshot would quietly deny an app a scope its
   * module already declares.
   */
  const scopeCatalog = (): readonly ScopeCatalogEntry[] =>
    registry.all().flatMap((entry) =>
      (entry.manifest.apiScopes ?? []).map((scope) => ({
        key: scope.key,
        label: scope.label,
        description: scope.description,
        family: scope.family,
        feature: scope.feature,
        access: scope.access,
        grants: scope.grants,
        restricted: scope.restricted === true,
      })),
    );

  const appRecords = new SqlAppRepository(executor, dialect);
  const lastingAccess = new LastingAccess(query);

  const billingService = new BillingService({
    charges: new SqlChargeRepository(executor, dialect),
    publish: async (event) => {
      await events.emit(event.type, event.payload);
    },
  });
  const appRequestLogger = new AppRequestLogger({
    write: (logs) =>
      // Platform-scoped: the log spans every store, and the rows carry the
      // store they belong to rather than being read through one.
      withRequestContext(platformContext(), () => appRecords.writeLogs(logs)),
    onError: (error) => {
      // eslint-disable-next-line no-console
      console.error('[app-logs] flush failed', error);
    },
  });
  const webhookLoopback = loopbackAllowed(config.env, process.env.DF_WEBHOOK_ALLOW_LOOPBACK);
  const assertWebhookUrl = (url: string) =>
    assertWebhookUrlValid(url, { allowLoopback: webhookLoopback });
  /** What somebody may do in a store now, asked afresh: for what runs without their session. */
  const heldBy = async (userId: string, storeId: StoreId): Promise<readonly string[]> => {
    const person = userId as never;
    const [user, inStore, onPlatform] = await Promise.all([
      identity.findUserById(person), identity.permissionsFor(person, storeId), identity.platformPermissionsFor(person),
    ]);
    if (user?.status !== 'active') return [];
    const asPartner = inStore.length > 0 ? null : await partnerService.partnerAccessTo(person, storeId);
    return registry.withImplied([...inStore, ...(asPartner?.permissions ?? []), ...onPlatform]);
  };
  const appService = new AppService({
    assertWebhookUrl,
    heldBy,
    withImplied: (permissions) => registry.withImplied(permissions),
    apps: appRecords,
    access: lastingAccess,
    scopeCatalog,
    publish: async (event) => {
      await events.emit(event.type, event.payload);
    },
    // Read from the operator's decisions. This returned nothing while the
    // review workflow did not exist, which failed closed correctly and also
    // meant no app could ever be published asking for a restricted scope.
    approvedScopesFor: (appId) => appRecords.approvedScopesFor(appId),
    cancelBillingFor: (appId, storeId) => billingService.cancelAllFor(appId, storeId),
    currentVersion: async (appId) => currentVersion(await appRecords.versionsFor(appId)),
    ensureAppSubscription: async (allowed, { appId, storeId, url, secret, eventTypes }) => {
      const existing = await webhookSubscriptions.forApp(storeId, appId, allowed.tx);
      for (const eventType of eventTypes) {
        const already = existing.find((entry) => entry.eventType === eventType);
        if (already) continue;
        await webhookSubscriptions.insert(allowed, storeId, {
          id: randomUUID(),
          appId,
          eventType,
          url,
          secret,
          status: 'active',
          consecutiveFailures: 0,
          disabledReason: null,
          version: 1,
        });
      }
    },
  });

  const appVersions = new AppVersionService(appRecords, {
    scope: (key) => scopeCatalog().find((entry) => entry.key === key),
    approvedScopesFor: (appId) => appRecords.approvedScopesFor(appId),
  });

  /**
   * Built AFTER `appService`, and that order is the point.
   *
   * Which apps may have their code run on a store is an application decision —
   * it is "installed, and not stopped by an operator", and the second half was
   * missing while this read installation rows directly. Wiring it to the
   * service rather than to the repository means the next thing that runs a
   * partner's bytes inherits the suspension check instead of rediscovering it.
   */
  const functionRegistry = new FunctionRegistry({
    deployments: new SqlDeploymentRepository(executor, dialect),
    // A partner's code runs only where both modules behind it are available.
    installedAppIds: async (storeId) =>
      (await moduleState.isEnabledForStore(storeId as StoreId, 'apps')) &&
      (await moduleState.isEnabledForStore(storeId as StoreId, 'functions'))
        ? appService.liveAppIdsOn(storeId as StoreId)
        : [],
    /**
     * Read off the manifest that declared the point.
     *
     * Only the module owning the decision knows whether a broken function
     * should stop it, so the answer lives with the declaration rather than in a
     * table here that would drift from it.
     */
    failureModeFor: (point) => {
      for (const entry of registry.all()) {
        const declared = (entry.manifest.functionPoints ?? []).find((p) => p.key === point);
        if (declared) return declared.onFailure;
      }
      // An undeclared point runs nothing, but if it somehow did, refusing to
      // block is the safer default for a decision nobody documented.
      return 'allow';
    },
    publish: async (event) => {
      await events.emit(event.type, event.payload);
    },
  });

  const storePermissions = () =>
    registry
      .permissions()
      .filter((entry) => isStoreGrantable(entry.item))
      .map((entry) => entry.item.key);
  const ownerPermissions = () =>
    registry
      .permissions()
      .filter(({ item }) => item.categories.includes('organization') || isStoreGrantable(item))
      .map((entry) => entry.item.key);
  const partnerRecords = new SqlPartnerRepository(query);
  const requestBuckets = (userId: string, storeId: string) =>
    [`partner-request:person:${userId}`, `partner-request:store:${storeId}`] as const;
  const partnerService = new PartnerService({
    partners: partnerRecords,
    access: lastingAccess,
    publish: async (event) => {
      await events.emit(event.type, event.payload);
    },
    /**
     * Read from the registry every time rather than captured once: `full`
     * access has to mean everything the store has NOW, and a snapshot taken at
     * boot would quietly withhold any permission a module declares later.
     */
    allStorePermissions: () =>
      registry
        .permissions()
        .filter((entry) => isStoreGrantable(entry.item))
        .map((entry) => entry.item.key),
    withImplied: (permissions) => registry.withImplied(permissions),
    offersClientAccess: true,
    requestLimit: {
      take: async (userId, storeId) => {
        const [person, store] = requestBuckets(userId, storeId);
        await rateLimiter.enforce(person, rateLimitBuckets.partnerRequest);
        await rateLimiter.enforce(store, rateLimitBuckets.partnerRequest).catch(async (error: unknown) => {
          await rateLimiter.refund(person, rateLimitBuckets.partnerRequest);
          throw error;
        });
      },
      giveBack: async (userId, storeId) => {
        for (const key of requestBuckets(userId, storeId)) await rateLimiter.refund(key, rateLimitBuckets.partnerRequest);
      },
    },
    storeDomain: process.env.DF_STOREFRONT_HOST ?? branding.domains.storefront,
    endStoreSessions: async (userIds, storeId) => {
      for (const userId of userIds) await sessions.revokeForStores(userId, [storeId], new Date());
    },
    closeStoreFor: (userId, storeId) => sessions.leaveStore(userId, storeId),
    foundOrganization: async (allowed, { name, ownerUserId }) => {
      const id = randomUUID() as OrganizationId;
      const records = new SqlIdentityRepository(executor, dialect, allowed.tx);
      await records.createOrganization({ id, name, requireSecureSignIn: false, createdAt: new Date() });
      await makeOwner(allowed, { records, ownerPermissions }, id, ownerUserId);
      return id;
    },
    leaveOrganization: async (input) => {
      await staffAccess.remove(input).catch((error: { reason?: string }) => {
        // Never given a store there, or gone from it already.
        if (error.reason !== 'staff.error.notHere') throw error;
      });
    },
  });
  const sessions = new SqlSessionRepository(query);
  const loginFlows = new SqlLoginFlowRepository(query);
  const verificationTokens = new SqlVerificationTokenRepository(query);

  /**
   * The one session secret, resolved once.
   *
   * It used to be resolved twice — here, and again in `main.ts` with a
   * DIFFERENT default. This side sealed cookies with a fixed development
   * string while the transport opened them with a fresh `randomUUID()`, so
   * outside an environment that set `SESSION_SECRET` the two could never agree
   * and every session cookie failed to open. Signing in worked, and nothing
   * after it did.
   *
   * Exposed on the platform rather than re-read from the environment, so there
   * is one value and no way for a second reader to disagree with it again.
   */
  const sessionSecret = resolveSessionSecret(config.env);
  /** Set below: it needs the mailer, which is built after the sign-in. */
  let verificationService: VerificationService | null = null;
  const authPorts = createAuthPorts({
    secret: sessionSecret,
    events,
    // Not waited for: a mail that cannot be sent must not change the answer.
    warnOfGuesses: async (userId) => {
      void verificationService?.warnOfGuesses(userId).catch((error: unknown) => {
        console.error('[security] The warning about wrong two-step codes was not sent.', error);
      });
    },
    entitlementsHashFor: async (storeId) => entitlements.hashFor(storeId),
  });
  const signupPolicy = new SqlSignupPolicyRepository(query);
  const auth = new AuthService(identity, sessions, loginFlows, authPorts, () => signupPolicy.read(),
    (userId, storeId) => partnerService.partnerAccessTo(userId, storeId));
  const products = new ProductRepositoryImpl(executor, dialect);
  /**
   * Custom fields for products (**B44-001** wrote them, **B49-003** shows them).
   *
   * One writer shared by the import and the product screen, so the conversion
   * and the validation have one implementation rather than two that agree until
   * one is edited.
   */
  const productMetafields = new ProductMetafieldWriter(executor, dialect);
  /**
   * Attached to the repository rather than passed as a fifth service argument.
   *
   * Metafields are storage for the product aggregate the way tags are, so they
   * belong on the port that owns the product's storage — and `ProductService`
   * is constructed in one place (**B42-002** / B43-003), which is the thing
   * that must stay true.
   */
  products.metafields = productMetafields;
  /**
   * A product's other languages (**B51-004**), attached for the same reason.
   *
   * `products_translations` has been provisioned since the entity declared
   * `translatableFields` and nothing has ever written a row to it. It is the
   * product's storage the way its tags and its custom fields are, so it hangs
   * off the same port rather than becoming another service argument.
   */
  products.translations = new SqlTranslationRepository(executor, 'products_translations', dialect);

  const toolkitPorts = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'Product',
  });

  const collections = new CollectionRepositoryImpl(executor, dialect);
  /**
   * A collection's other languages (**B53-005**), attached the way the
   * product's is — it is the collection's own storage, so it hangs off the
   * repository rather than becoming another service argument.
   */
  collections.translations = new SqlTranslationRepository(
    executor,
    'collections_translations',
    dialect,
  );
  const collectionToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'Collection',
  });

  const customerRecords = new CustomerRepositoryImpl(executor, dialect);
  const segmentRecords = new SqlSegmentRepository(executor, dialect);
  const companyRecords = new SqlCompanyRepository(executor, dialect);
  const companyToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'Company',
    ownerTable: 'companies',
  });
  const customerToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'Customer',
  });

  const requests = new SqlRequestRepository(executor, dialect);
  const requestToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'Request',
  });

  const pageRecords = new SqlPageRepository(executor, dialect);
  const menuRecords = new SqlMenuRepository(executor, dialect);
  /** What menus link to: one reader for the editor and the storefront. */
  const menuTargets = new SqlMenuTargets(executor, dialect, (storeId, moduleId) =>
    moduleState.isEnabledForStore(storeId as StoreId, moduleId),
  );
  const earlierHandles = new SqlEarlierHandles(executor, dialect);
  const menuService = new MenuService(menuRecords, {
    earlier: earlierHandles,
    targets: menuTargets,
    // The write itself clears the store's pages.
    changed: async () => {},
    remove: (menu) => menuRecords.remove(menu),
    translations: new SqlTranslationRepository(executor, 'menus_translations', dialect),
    storeLocales: localesHere,
  });
  // A new store starts with a blog and the two menus every theme names, in its language.
  events.subscribe('content', 'auth.tenant.created', async (envelope) => {
    const { storeId } = envelope.payload as { storeId: string };
    await withRequestContext(jobContext(storeId), async () =>
      menuService.ensureDefaults(
        await blogPostService.defaultBlog(),
        (await storeRow<{ default_locale: string }>(storeId, 'default_locale'))?.default_locale,
      ),
    );
  });
  const blogPostRecords = new SqlBlogPostRepository(executor, dialect);
  const blogRecords = new SqlBlogRepository(executor, dialect);
  /** Live post addresses per language, for a blog rename's fan-out (**B62-004**). */
  const blogPostAddresses = new SqlBlogPostAddresses(executor, dialect);
  const definitions = new SqlDefinitionRepository(executor, dialect);
  const entries = new SqlEntryRepository(executor, dialect);
  const pageToolkit = createToolkitPorts({ executor, events, dialect, ownerEntity: 'Page', anyScript: true });

  /**
   * Blog comments. `SqlCommentPolicy` is the only thing that knows where a
   * blog's policy lives; bind another `CommentPolicyPort` here to move it.
   */
  const commentRecords = new SqlCommentRepository(executor, dialect);
  const commentService = new CommentService(
    commentRecords,
    new SqlCommentPolicy(executor, dialect),
    createToolkitPorts({
      executor,
      events,
      dialect,
      ownerEntity: 'BlogComment',
      ownerTable: 'blog_comments',
    }),
    // Local rules only. A provider would be another `SpamCheckPort` here.
    new LocalSpamCheck(commentRecords),
  );
  const hashCommentIp = commentIpHasher(sessionSecret);

  /**
   * The one writer of `url_redirects`.
   *
   * Shared rather than constructed per caller, because there are now two
   * reasons a row appears — the platform recording a handle change, and a
   * merchant asking for one — and two repositories would be two places for the
   * rules about retiring and repointing to drift apart.
   */
  const urlRedirects = new SqlUrlRedirects(executor, dialect);

  /**
   * Built once and shared by the module surface and the controller.
   *
   * These were two separate constructions of the same service, which is how a
   * capability gets wired into one and not the other — the SEO repository was
   * added to both by hand, and nothing would have failed if it had not been.
   */
  /**
   * Built once and shared, for the reason `pageService` above is (**B42-002**).
   *
   * These two were each constructed twice — once on the platform services
   * object and once for the catalog controller — and Batch 42 wired the product
   * SEO repository into one of them. The routes therefore ran without a
   * satellite table while the panel, the endpoint and the 200 all looked
   * correct. Two construction sites for one service is the defect; a service
   * that refuses to report a save it cannot make is the guard; ONE construction
   * site is the fix, and it is what removes the class rather than the instance.
   */
  /**
   * Records a 301 the PLATFORM wrote, on behalf of a rename (**B57-004**).
   *
   * Through the same `RedirectService` the import writes through, so a
   * merchant's own rules and the ones recorded for a rename go through one
   * door — including its refusal to repoint a source somebody fixed by hand.
   * `bySystem` so the redirects screen can say **Automatic** rather than
   * "Added by you" for a rule the merchant never typed (**B58-007**).
   *
   * One function shared by products and collections rather than one per
   * entity: two copies of a swallowed-error path is two places for the
   * swallowing to stop matching (**B43-003** is what two construction sites
   * for one service cost last time).
   */
  /**
   * The same rule, written so the caller can hear a refusal (**B62-004**).
   *
   * `recordSystemRedirect` below swallows, and that is right for ONE address:
   * the merchant's own rule wins, the save succeeded, and there is nothing for
   * them to do. It is wrong for a blog rename, which writes one rule per live
   * post — swallowing there turns "two hundred links kept alive" and "a
   * hundred and sixty kept alive" into the same silent success. The blog
   * service counts, so it needs the throw.
   */
  const recordRedirectStrict = async (from: string, to: string): Promise<void> => {
    // The new address is in use, so a rule of ours that leads away from it is
    // over. Without this, a second change back to it is refused as a circle.
    const away = await urlRedirects.findByPath(to);
    if (away?.bySystem) await urlRedirects.remove(away.id);
    await new RedirectService(urlRedirects, async (type, payload) => {
      await events.emit(type, payload);
    }).create({ from, to, bySystem: true });
  };

  const recordSystemRedirect = async (from: string, to: string): Promise<void> => {
    try {
      await recordRedirectStrict(from, to);
    } catch {
      /**
       * A rule the merchant already wrote for this address wins.
       *
       * `create` refuses a source that already redirects rather than replacing
       * it — deliberately, so re-running an import cannot repoint a rule
       * somebody fixed by hand. The same argument holds here: the translation
       * still saves, and the merchant's own rule is left alone. Swallowed
       * rather than surfaced because the SAVE succeeded, and reporting a
       * failure for the redirect would tell them their translation did not
       * land.
       */
    }
  };

  const makeProductService = (storeId: string) =>
    new ProductService(
      products,
      toolkitPorts,
      storeId as never,
      new SqlSeoRepository(executor, 'products_seo', dialect),
      /**
       * Which languages this store publishes in (**B51-004**).
       *
       * Read here rather than in the module, because `stores` belongs to auth
       * and catalog may not read another module's tables (§14.1) — the same
       * argument the history reader's actor lookup makes. Bound per service
       * rather than per call: a product screen asks once, and the answer cannot
       * change inside one request.
       */
      () => localesOf(storeId),
      recordSystemRedirect,
    );

  const makeCollectionService = (storeId: string) =>
    new CollectionService(
      collections,
      collectionToolkit,
      storeId as never,
      /**
       * `collections_seo`, provisioned since `Collection` declared `seo: true`
       * and read by the storefront since Batch 41 — with nothing able to write
       * a row until Batch 43 (**B42-003**).
       */
      new SqlSeoRepository(executor, 'collections_seo', dialect),
      () => localesOf(storeId),
      /**
       * A translated collection address moves like any other (**B59-004**).
       *
       * The same writer the product service uses, so `/fr-ca/collections/…`
       * and `/fr-ca/products/…` rules are written by one thing and labelled
       * the same way.
       */
      recordSystemRedirect,
      /**
       * Membership writes look products up in THIS store before they store
       * an id. The product repository is already store-scoped, so another
       * store's id, a deleted product and a typo all come back missing.
       */
      products,
    );

  /**
   * A store's own fields on its posts, pages and blogs: what they are, and
   * what each record holds in them.
   */
  const metaobjectToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    anyScript: true,
    ownerEntity: 'MetaobjectEntry',
    // The entity is MetaobjectEntry but the table is metaobject_entries — the
    // plural is irregular, so it is stated rather than guessed at.
    ownerTable: 'metaobject_entries',
  });
  const customFieldService = new CustomFieldService(new SqlFieldDefinitionRepository(executor, dialect), {
    contentTypeHere: async (id) => (await definitions.findById(id)) !== null,
    emit: metaobjectToolkit.emit,
    // The shop is in no list, so nothing of it is indexed.
    fieldsChanged: async (owner) => (owner === 'shop' ? undefined : fieldIndex.fieldsChanged(owner)),
    values: (owner) => heldFieldValues[owner],
    erasures: new SqlFieldErasures(executor, dialect, events, 'metafield_definitions', (id) => staffName(id)),
  });
  const heldFieldValues = {
    article: new SqlHeldFieldValues(executor, dialect, 'blog_posts_metafields', 'blog_post_revisions'),
    page: new SqlHeldFieldValues(executor, dialect, 'pages_metafields', 'page_revisions'),
    blog: new SqlHeldFieldValues(executor, dialect, 'blogs_metafields', null),
    shop: new SqlHeldFieldValues(executor, dialect, 'stores_metafields', null),
  };
  /** What lists, unique values and "used in" know of every record's fields. */
  const fieldIndex: SqlFieldIndex = new SqlFieldIndex(query, {
    definition: (id) => definitions.findById(id),
    customFields: (owner) => customFieldService.list(owner),
  });
  const fieldLists = new SqlFieldLists(query, fieldIndex, async (storeId) =>
    (await storeRow<{ time_zone: string | null }>(storeId, 'time_zone'))?.time_zone ?? 'UTC',
  );
  /** What a form shows of a file somebody chose, for whoever may see files. */
  const fileLabel = async (id: string) => {
    const file = await libraryFile(id);
    const storeId = requireStoreContext('content.fields').storeId as StoreId;
    return file && {
      id: file.id,
      name: file.name,
      url: storageUrlFor(storeId, file.storageKey, file.contentVersion),
      alt: file.alt,
      mimeType: file.mimeType,
    };
  };
  const recordLabels = new SqlRecordLabels(executor, dialect);
  const fieldsOn = (owner: FieldOwner, table: string) =>
    new RecordFields(owner, customFieldService, new SqlFieldValueRepository(executor, table, dialect), {
      entries: (ids) => metaobjectService.labels(ids),
      file: fileLabel,
      records: (kind, ids) => recordLabels.named(kind, ids),
    });
  const recordFields = {
    article: fieldsOn('article', 'blog_posts_metafields'),
    page: fieldsOn('page', 'pages_metafields'),
    blog: fieldsOn('blog', 'blogs_metafields'),
    shop: fieldsOn('shop', 'stores_metafields'),
  };
  const storeToolkit = createToolkitPorts({ executor, events, dialect, ownerEntity: 'Store', ownerTable: 'stores' });
  /** Which parts of the store's own record changed. Names alone: contact details are among them. */
  const recordStoreChange = (message: string) => (storeId: string, changed: readonly string[]) =>
    storeToolkit.recordTimeline({
      ownerId: storeId,
      message,
      changes: changed.map((field) => ({ field, from: null, to: null })),
    });
  const brands = new SqlStoreBrandRepository(query);
  const shopFields = new ShopFields(recordFields.shop, {
    together: (work) => query.together(work),
    saved: async (storeId, names) => {
      await query.table('stores', { scope: 'none' }).where('id', storeId).update({ updated_at: now() });
      await recordStoreChange('Shop fields updated')(storeId, names);
    },
  });

  const pageAddresses = new SqlPageAddresses(executor, dialect);
  /**
   * A type with pages is something staff write in every day, so it is a row of
   * its own under Content, by the name the merchant gave it. A manifest cannot
   * know those names.
   */
  hooks.register<readonly NavigationEntry[]>({
    moduleId: 'content',
    tier: 'platform',
    kind: 'filter',
    target: 'admin.menu',
    handler: async (entries, { storeId, data }) => {
      if (data?.shell !== 'store' || !storeId || !entries.some(({ moduleId }) => moduleId === 'content')) return entries;
      const types = await pageAddresses.typesWithPages(storeId, TYPES_IN_MENU);
      if (types.length === 0) return entries;
      const permitted = entries.find(({ id }) => id === 'metaobjects')?.permitted;
      return [
        ...entries.map((entry) => (entry.id === 'metaobjects' ? { ...entry, label: 'All content types', labelKey: 'nav.store.allContentTypes' } : entry)),
        ...types.map(({ id, type, name }, at) => ({
          moduleId: 'content',
          id: `content-type-${id}`,
          label: name,
          path: storePaths.metaobjectEntries(':handle', type),
          parentId: 'content',
          section: 'primary',
          position: at - TYPES_IN_MENU,
          permission: 'content.read',
          permitted,
        })),
      ];
    },
  });
  const pagePartsOf = (table: 'metaobject_entries' | 'metaobject_definitions') => ({
    seo: new SqlSeoRepository(executor, `${table}_seo`, dialect),
    translations: new SqlTranslationRepository(executor, `${table}_translations`, dialect),
  });
  const entryParts = pagePartsOf('metaobject_entries');
  const typeParts = pagePartsOf('metaobject_definitions');

  const pageService = new PageService(
    pageRecords,
    pageToolkit,
    /**
     * The search listing, in the table the entity toolkit provisioned when
     * `Page` declared `seo: true` — and which nothing had written to until
     * Batch 10.
     */
    new SqlSeoRepository(executor, 'pages_seo', dialect),
    /**
     * Redirects for handle changes. The storefront has read this table since it
     * was built; nothing wrote it, so renaming a page silently broke every link
     * to it.
     */
    urlRedirects,
    () => new Date(),
    /**
     * Saved versions of a page's body — the table Batch 16 said was missing
     * when it shipped History and stated plainly that nothing could be
     * restored.
     */
    new SqlPageRevisionRepository(executor, dialect),
    /**
     * The editor's name for a version row.
     *
     * A direct read rather than an import of the auth module: content may not
     * reach into another module's internals, and this asks the one question it
     * needs. Unnamed people are left null rather than shown as an id.
     */
    async (userId) => {
      // `users` is platform-scoped — a person exists above any store.
      const row = await query
        .table<{ first_name: string | null; last_name: string | null }>('users', {
          scope: 'none',
        })
        .select('first_name', 'last_name')
        .where('id', userId)
        .whereNull('deleted_at')
        .first();
      return row ? fullName({ firstName: row.first_name, lastName: row.last_name }) : null;
    },
    /**
     * A page's other languages (**B53-005**).
     *
     * `pages_translations` has been provisioned since `Page` declared its
     * translatable fields — the fourth satellite in this family to have been
     * read by nothing and written by nothing until the capability it belongs to
     * was wired.
     */
    new SqlTranslationRepository(executor, 'pages_translations', dialect),
    localesHere,
    /**
     * A translated page address moves like any other (**B59-004**).
     *
     * The same writer products and collections use, so every `/fr-ca/…` rule
     * this platform records is written by one thing and labelled the same way.
     */
    recordSystemRedirect,
    recordFields.page,
    pageAddresses,
    earlierHandles,
    fieldIndex,
  );

  /**
   * Blog posts, built once and shared by the controller and the scheduler —
   * for the reason `pageService` above is (**B42-002**).
   */
  const blogToolkit = createToolkitPorts({ executor, events, dialect, ownerEntity: 'Blog' });
  const blogPostToolkit = createToolkitPorts({ executor, events, dialect, ownerEntity: 'BlogPost' });
  const storeTimeZone = async (storeId: string): Promise<string> =>
    (await storeRow<{ time_zone: string | null }>(storeId, 'time_zone'))?.time_zone ?? 'UTC';
  const personName = (row: { first_name: unknown; last_name: unknown }): string =>
    fullName({ firstName: row.first_name, lastName: row.last_name }) ?? '';
  /**
   * People who may be named as an author HERE: an active membership of the
   * store in context. Accounts are above any store, so without the join an id
   * from another shop would be answered with that person's name.
   */
  const staffHere = () =>
    query
      .table<{ id: string; first_name: string | null; last_name: string | null }>(
        'users',
        { scope: 'none', alias: 'u' },
      )
      .distinct()
      .select('u.id', 'u.first_name', 'u.last_name')
      .join('memberships', compare(col('m.user_id'), '=', col('u.id')), 'm')
      .where('m.store_id', requireStoreContext('content.staff').storeId as string)
      .where('m.status', 'active')
      .whereNull('m.deleted_at')
      .whereNull('u.deleted_at');

  const staffName = async (userId: string): Promise<string | null> => {
    // Or somebody a partner sent, also after they left: what they did here stays theirs.
    const row = (await staffHere().where('u.id', userId).first()) ?? (await query
      .table<{ first_name: string | null; last_name: string | null }>('users', { scope: 'none', alias: 'u' })
      .select('u.first_name', 'u.last_name')
      .join('partner_staff', compare(col('m.user_id'), '=', col('u.id')), 'm')
      .join('partner_store_links', compare(col('l.partner_id'), '=', col('m.partner_id')), 'l')
      .where('u.id', userId)
      .where('l.store_id', requireStoreContext('content.staff').storeId as string)
      .where('l.created_by_partner', false)
      .whereNotNull('l.decided_at')
      .first());
    return row ? personName(row) : null;
  };

  const blogPostService = new BlogPostService(
    blogPostRecords,
    blogRecords,
    new SqlSeoRepository(executor, 'blog_posts_seo', dialect),
    new SqlTranslationRepository(executor, 'blog_posts_translations', dialect),
    localesHere,
    // A translated address moves like any other (**B61-004**).
    recordSystemRedirect,
    {
      earlier: earlierHandles,
      tags: new SqlBlogPostTags(executor, dialect),
      revisions: new SqlBlogPostRevisions(executor, dialect),
      toolkit: blogPostToolkit,
      comments: commentService,
      fields: recordFields.article,
      index: fieldIndex,
      staff: {
        nameOf: staffName,
        list: async () =>
          (await staffHere().orderBy('u.first_name', 'ASC').limit(250).get()).map((row) => ({
            authorName: personName(row),
            authorUserId: String(row.id),
          })),
      },
      /** An image in this store's own library, and only an image. */
      imageOf: async (fileId) => {
        const storeId = requireStoreContext('content.images').storeId as string;
        // Content cannot be on without it, by any switch there is. A row written
        // some other way must still not open a library that is closed.
        if (!(await moduleState.isEnabledForStore(storeId as StoreId, 'files'))) return null;
        const file = await new SqlFileRepository(executor, storeId, dialect).get(fileId);
        if (!file || !file.mimeType.startsWith('image/')) return null;
        return {
          url: storageUrlFor(storeId as StoreId, file.storageKey, file.contentVersion),
          alt: file.alt,
          width: file.width,
          height: file.height,
        };
      },
    },
  );

  /** Same two questions `imageOf` asks: is the library open, and is it in there. */
  const libraryFile = async (fileId: string) => {
    const storeId = requireStoreContext('content.files').storeId as string;
    if (!(await moduleState.isEnabledForStore(storeId as StoreId, 'files'))) return null;
    return new SqlFileRepository(executor, storeId, dialect).get(fileId);
  };
  const fileHere = async (fileId: string): Promise<boolean> => (await libraryFile(fileId)) !== null;
  const metaobjectService = new MetaobjectService(definitions, entries, metaobjectToolkit, fileHere, {
    ...NO_EXTRAS,
    history: new SqlEntryRevisions(executor, dialect),
    erasures: new SqlFieldErasures(executor, dialect, events, 'metaobject_definitions', staffName),
    nameOf: staffName,
    seo: entryParts.seo,
    index: fieldIndex,
    addresses: pageAddresses,
    languages: {
      outdated: async (owner, id, fields) => {
        if (fields.length > 0) await (owner === 'entry' ? entryParts : typeParts).translations.markOutdated(id, fields);
      },
    },
  }, {
    file: libraryFile,
    records: (kind, ids) => recordLabels.named(kind, ids),
  });
  /** A file by its name, or by the address this store serves it at. The host in an address is never asked. */
  const filesByName: FilesByName = {
    find: async (names) => {
      const storeId = requireStoreContext('content.import.files').storeId as string;
      const found = new Map<string, readonly string[]>();
      if (!(await moduleState.isEnabledForStore(storeId as StoreId, 'files'))) return found;
      const library = new SqlFileRepository(executor, storeId, dialect);
      // slow-pattern: our own configuration, never a request.
      const origin = storageConfig.publicBaseUrl.replace(/\/+$/, '');
      const here = `/files/${storeId}/`;
      for (const name of names) {
        const path = name.startsWith(`${origin}/`) ? name.slice(origin.length) : name;
        if (!path.startsWith(here)) continue;
        const file = await library.getByAddress(path.slice(here.length).split(/[?#]/)[0]!);
        if (file) found.set(name, [file.id]);
      }
      const called = names.filter((name) => !found.has(name));
      for (const file of await library.named(called)) {
        found.set(file.name, [...(found.get(file.name) ?? []), file.id]);
      }
      return found;
    },
    addressesOf: async (ids) => {
      const storeId = requireStoreContext('content.export.files').storeId as string;
      const files = await new SqlFileRepository(executor, storeId, dialect).withIds(ids);
      return new Map(files.map((file) => [file.id, storageUrlFor(storeId, file.storageKey)]));
    },
  };
  const entryImports = new EntryImportService(
    new SqlEntryImports(executor, dialect),
    metaobjectService,
    new SqlEntryFileNames(executor, dialect, filesByName),
    openEntryFile,
    {
      now: () => new Date(),
      newId: metaobjectToolkit.newId,
      slugify: metaobjectToolkit.slugify,
      timeZone: async () => storeTimeZone(requireStoreContext('content.import').storeId as string),
      taken: (typeId, key, values) => fieldIndex.taken({ kind: 'entry', typeId }, key, values),
      clearOnce: writes.once,
      mayNow: async (userId) => {
        const held = await heldBy(userId, requireStoreContext('content.import').storeId as StoreId);
        return {
          write: held.includes('content.entries.manage'),
          publish: held.includes('content.publish') || held.includes('content.entries.publish'),
          files: held.includes('files.read'),
          content: held.includes('content.read'),
        };
      },
      nameOf: staffName,
    },
  );
  const entryPageService = new EntryPageService(
    metaobjectService,
    { entries: entryParts, types: typeParts },
    localesHere,
    recordSystemRedirect,
    metaobjectToolkit.emit,
    metaobjectToolkit.slugify,
  );

  /**
   * What a store trades in.
   *
   * One reader, used by catalog adoption and by the zero-price fallback, so an
   * imported product and an unpriced one cannot disagree about a shop's
   * currency. USD when a store has never been given one.
   */
  const currencyOf = async (storeId: string): Promise<string> => {
    const row = await storeRow<{ base_currency: string | null }>(storeId, 'base_currency');
    return row?.base_currency ?? 'USD';
  };

  /**
   * Which languages a store publishes in (**B51-004**).
   *
   * Core's reader over the stored list, so this, the settings screen that edits
   * it and the storefront's `shop.enabled_locales` cannot disagree — including
   * about a store that has never opened the languages card, which publishes in
   * its default language and nothing else.
   */
  const localesOf = async (storeId: string): Promise<readonly string[]> => {
    const row = await storeRow<{ locales: unknown; default_locale: string | null }>(
      storeId,
      'locales',
      'default_locale',
    );
    return parseEnabledLocales(row?.locales, String(row?.default_locale ?? 'en-US'));
  };

  /**
   * The central scheduler the manifest contract has always referred to.
   *
   * Built here so a job is wired the way everything else is — from ports — and
   * NOT started here: `start()` is the transport's call, so a test, a CLI
   * command or a script that constructs the platform does not begin publishing
   * things as a side effect of existing.
   */
  const jobs = new JobRunner({
    now: () => new Date(),
    // eslint-disable-next-line no-console
    warn: (message, error) => console.warn(message, error ?? ''),
    // eslint-disable-next-line no-console
    info: (message) => console.log(message),
  });

  const adCampaigns = new SqlAdCampaignRepository(executor, dialect);

  const discountRepository = new SqlDiscountRepository(
    executor,
    dialect,
    discountsManifest.resources![0]!,
    query,
  );

  const giftCardRepository = new SqlGiftCardRepository(
    executor,
    dialect,
    giftCardsManifest.resources![0]!,
    query,
  );

  /**
   * One service for the admin and, when the checkout learns to spend a card,
   * for that too. Two would be two answers to "what is this card worth", and
   * the one the shopper got would be the one that mattered.
   */
  const giftCardService = new GiftCardService({
    newId: () => randomUUID(),
    now: () => new Date(),
    list: () => giftCardRepository.list(parseListQuery(new URLSearchParams())).then((page) => page.nodes),
    find: (id) => giftCardRepository.findById(id),
    findByHash: (hash) => giftCardRepository.findByHash(hash),
    insert: (card) => giftCardRepository.insert(card).then(() => undefined),
    update: (card) => giftCardRepository.update(card, card.version - 1).then(() => undefined),
    deduct: (id, amount) => giftCardRepository.deduct(id, amount),
    refund: (id, amount) => giftCardRepository.refund(id, amount),
  });

  /**
   * One service for the admin and the checkout.
   *
   * Two would be two answers to "does this code apply", and the one the shopper
   * gets would be the one that mattered.
   */
  const discountService = new DiscountService({
    newId: () => randomUUID(),
    now: () => new Date(),
    list: () => discountRepository.list(parseListQuery(new URLSearchParams())).then((page) => page.nodes),
    find: (id) => discountRepository.findById(id),
    findByCode: (code) => discountRepository.findByCode(code),
    insert: (discount) => discountRepository.insert(discount).then(() => undefined),
    update: (discount) => discountRepository.update(discount, discount.version - 1).then(() => undefined),
    countRedemption: (id) => discountRepository.countRedemption(id),
    releaseRedemption: (id) => discountRepository.releaseRedemption(id),
  });

  /**
   * One service, shared by the partner controller and the operator routes.
   *
   * Two would be two state machines: the guard that says a decided request is
   * final has to be the same object on both sides, or an operator and a partner
   * can disagree about whether a request is still open.
   */
  const adService = new AdCampaignService({
    newId: () => randomUUID(),
    now: () => new Date(),
    list: (organizationId) => adCampaigns.list(organizationId),
    find: (organizationId, id) => adCampaigns.find(organizationId, id),
    insert: (campaign) => adCampaigns.insert(campaign),
    update: (campaign) => adCampaigns.update(campaign),
    appsFor: async (organizationId) =>
      (await appService.appsForPartner(organizationId)).map((entry) => ({
        id: entry.id,
        name: entry.name,
      })),
    emit: async (event, payload) => {
      await events.emit(event, payload as never);
    },
  });

  const partnerLeadRecords = new SqlPartnerLeadRepository(query);
  /** One service for the partner's side and the operator's, so that they agree on what is answered. */
  const partnerLeads = new PartnerLeadService({
    newId: () => randomUUID(),
    now: () => new Date(),
    leads: partnerLeadRecords,
    referrals: (partnerId, page) => partnerRecords.referralsFor(partnerId as never, page),
    referralCounts: (partnerId, since) => partnerRecords.referralCounts(partnerId as never, since),
    across: (work) => withRequestContext(platformContext(), work),
  });
  const partnerNotices = new PartnerNoticeService(
    [
      {
        name: 'app', permission: 'partner.read', modules: ['apps'],
        read: async (partnerId, window) => (await appRecords.stopsFor(partnerId, window)).map((entry) => ({
          id: entry.id, at: entry.at, kind: entry.kind === 'suspended' ? 'app-suspended' : 'app-reactivated',
          subject: entry.appName, appId: entry.appId, detail: entry.detail,
        })),
      },
      {
        name: 'campaign', permission: 'ads.read', modules: ['ads'],
        read: async (partnerId, window) => (await adCampaigns.answersFor(partnerId, window)).map((entry) => ({
          id: entry.id, at: entry.at, kind: entry.accepted ? 'campaign-accepted' : 'campaign-declined',
          subject: entry.name, detail: entry.reason,
        })),
      },
      {
        name: 'lead', permission: 'referrals.read', modules: ['distribution'],
        read: async (partnerId, window) => (await partnerLeadRecords.answersFor(partnerId, window)).map((entry) => ({
          id: entry.id, at: entry.at, kind: entry.accepted ? 'lead-accepted' : 'lead-declined',
          subject: entry.businessName, detail: entry.answer,
        })),
      },
      {
        name: 'scope', permission: 'partner.read', modules: ['apps'],
        read: async (partnerId, window) => (await appRecords.scopeAnswersFor(partnerId, window)).map((entry) => ({
          id: entry.id, at: entry.at, kind: entry.kind === 'approved' ? 'scope-approved' : 'scope-denied',
          subject: entry.appName, appId: entry.appId, scope: entry.scope, detail: entry.detail,
        })),
      },
      {
        name: 'store', permission: 'partner.read', modules: [],
        read: async (partnerId, window) => (await partnerRecords.answersFor(partnerId as never, window)).map((entry) => ({
          id: entry.id, at: entry.at, kind: entry.approved ? 'store-approved' : 'store-ended',
          subject: entry.storeName, detail: entry.reason,
        })),
      },
    ],
    (moduleId) => moduleState.isEnabledPlatformWide(moduleId),
  );

  const locations = new SqlLocationRepository(executor, dialect);
  const levels = new SqlLevelRepository(executor, dialect);
  const adjustments = new SqlAdjustmentRepository(executor, dialect);
  const purchaseOrders = new SqlPurchaseOrderRepository(executor, dialect);
  const transfers = new SqlTransferRepository(executor, dialect);

  // One inventory service, shared by the purchase-order and transfer services.
  // Receiving stock must leave the same audit trail whatever caused it, and it
  // does so precisely because there is only one code path that moves a level.
  const inventoryToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'InventoryLevel',
  });
  const inventory = new InventoryService(
    levels,
    adjustments,
    locations,
    inventoryToolkit,
    // A location's history goes to `locations_timeline`, not the levels one.
    createToolkitPorts({ executor, events, dialect, ownerEntity: 'Location' }),
  );

  const purchaseOrderToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'PurchaseOrder',
  });
  const transferToolkit = createToolkitPorts({
    executor,
    events,
    dialect,
    ownerEntity: 'Transfer',
  });

  /**
   * Widgets come from the manifests; the numbers come from the modules. Core
   * composes the two and never queries a module's tables to build a card.
   */
  const dashboard = new DashboardService({
    registry,
    providers: [
      catalogMetrics(executor, dialect),
      ordersMetrics(executor, dialect),
      customersMetrics(executor, dialect),
      inventoryMetrics(executor, dialect),
      contentMetrics(executor, dialect),
      {
        moduleId: 'storefront',
        metrics: { unreadMessages: () => contactMessages.unread() },
        links: {
          storefront: () => storefrontUrlFor(requireStoreContext('dashboard.storefront').storeId as string, '/'),
        },
      },
      /**
       * The set-up guide's steps. A provider like any other, so the checklist
       * arrives through the same slot as every metric rather than being special
       * cased into the home screen.
       */
      {
        moduleId: 'platform',
        metrics: {},
        checklists: {
          setup: async () => {
            const storeId = requireStoreContext('platform.setup').storeId as string;
            const row = await storeRow<{ handle: string }>(storeId, 'handle');
            return setupSteps(executor, dialect, String(row?.handle ?? ''), (moduleId) =>
              moduleState.isEnabledForStore(storeId as StoreId, moduleId),
            );
          },
        },
      },
    ],
    // A disabled module's card disappears with it — the same toggle, one place.
    isModuleAvailable: (storeId, moduleId) => moduleState.isEnabledForStore(storeId, moduleId),
  });

  /**
   * Outbound webhooks.
   *
   * Subscribed to EVERY event type any module declares as emitted, so a module
   * gets an integration surface by declaring an event rather than by knowing
   * webhooks exist (§31.9). Delivery is recorded here and sent on the drain, so
   * a slow receiver never makes a merchant's save slow.
   */
  const webhookSubscriptions = new SqlWebhookSubscriptionRepository(executor, dialect);
  const webhookDeliveries = new SqlWebhookDeliveryRepository(executor, dialect);
  const appNotices = new AppNotices({
    events: () => registry.events(),
    access: lastingAccess,
    app: async (appId, storeId) => {
      const app = await appService.hearingOn(appId, storeId);
      return app && { ...app, permissions: registry.withImplied(app.permissions) };
    },
    subscriptions: webhookSubscriptions,
  });
  const webhooks = new WebhookDeliveryService({
    appNotices,
    subscriptions: webhookSubscriptions,
    deliveries: webhookDeliveries,
    transport: httpTransport({ allowLoopback: webhookLoopback }),
    isModuleAvailable: (storeId, moduleId) => moduleState.isEnabledForStore(storeId, moduleId),
    isStoreSuspended,
  });

  /** Event types already reported as unscoped, so each is said once. */
  const unscopedEventsSeen = new Set<string>();

  for (const entry of registry.events()) {
    if (entry.item.direction !== 'emits') continue;
    events.subscribe('core.webhooks', entry.item.type, async (envelope) => {
      /**
       * A webhook subscription belongs to a STORE, so an event emitted without
       * one has nobody to deliver to.
       *
       * This used to call `requireStoreContext`, which threw on every
       * platform-level event — `auth.tenant.created`, `auth.user.created`,
       * `auth.partner.created` — because none of them has a store context by
       * definition: the store does not exist yet, or the subject is a person
       * rather than a shop. The event bus caught it, logged it and carried on,
       * so signing up printed a stack trace that meant nothing was wrong and
       * every real delivery failure looked the same as the noise.
       *
       * Skipping is the correct answer and not merely the quiet one: at
       * tenant-creation time no subscription for that store can exist yet.
       */
      const storeId = getRequestContext()?.storeId ?? null;
      if (storeId === null) {
        /**
         * Said ONCE per event type, not once per occurrence.
         *
         * Skipping silently would have traded a stack trace on every signup for
         * no trace at all — and a store-scoped event that genuinely lost its
         * context would then disappear without anyone knowing. One line per
         * type is short enough to read and specific enough to act on: the
         * platform-level events say it at boot and never again, and anything
         * unexpected in that list is the thing to look at.
         */
        if (!unscopedEventsSeen.has(entry.item.type)) {
          unscopedEventsSeen.add(entry.item.type);
          console.info(
            `INFO [Webhooks] "${entry.item.type}" is emitted without a store context, ` +
              'so it is not delivered to webhook subscriptions — those belong to a store.',
          );
        }
        return;
      }

      await webhooks.enqueue({
        moduleId: entry.moduleId,
        storeId,
        eventId: envelope.id,
        eventType: envelope.type,
        occurredAt: envelope.occurredAt,
        payload: envelope.payload,
      });
    });
  }

  // 5. Compose the API surface. Throws on collision rather than picking a winner.
  composeApiRoutes(registry);
  const routes = buildRouteRegistry(registry);

  /**
   * Sends what is due, across every store.
   *
   * Runs in a PLATFORM-scoped context, which is the escape hatch the tenant
   * guard already defines for exactly this: background work that legitimately
   * spans tenants. Wrapping it here rather than loosening the guard keeps the
   * rule intact and makes the one place that crosses stores visible.
   */
  const drainWebhooks = (limit?: number) =>
    withRequestContext(platformContext(), () => webhooks.drain(limit));

  /**
   * The public storefront, assembled from the same executor everything else
   * uses — so the tenant guard that protects the admin API protects this too.
   *
   * The resolver is the boundary: it turns a Host header into a store, and
   * every query downstream reads that store from the ambient context rather
   * than from an argument.
   */
  /**
   * What a storefront enquiry becomes.
   *
   * Built here because this is the only place that has both the storefront and
   * the orders module — which is exactly why the storefront declares a port
   * rather than importing one. A quote goes through RequestService rather than
   * its repository, so it gets the reference sequence, the timeline entry and
   * the `orders.request.submitted` event a merchant's notifications rely on.
   *
   * No context is established here: the storefront handler already runs the
   * whole submission inside the store's context, and re-wrapping would be a
   * second place deciding which tenant this is.
   */
  const storefrontSubmissionsFor = (storeId: string, currency: string) => {
    const quotes = new RequestService(
      requests,
      {
        ...requestToolkit,
        setting: async (key, fallback) =>
          ((await settings.get(key, storeId as never)).value as never) ?? fallback,
      },
      storeId as never,
    );
    /**
     * The shared factory, not a fourth construction of the same service.
     *
     * This one only reads a product, so the missing SEO repository was never a
     * live defect here — which is exactly how B42-002 stayed invisible in the
     * one place it WAS live. A service built two ways is a service that behaves
     * two ways the day somebody calls a different method on it.
     */
    const catalogue = makeProductService(storeId as string);

    return new SqlStorefrontSubmissions(
      quotes as never,
      {
        byId: async (productId) => {
          const product = await catalogue.get(productId).catch(() => null);
          return product
            ? {
                id: product.id,
                title: product.title,
                priceAmountMinor: product.price ? String(product.price.amountMinor) : null,
              }
            : null;
        },
      },
      /**
       * The contact list an enquiry is recorded against.
       *
       * Built per store like everything else here — a customer belongs to one
       * store, and a service constructed outside that scope would look one up
       * in whichever store happened to build it.
       */
      {
        identify: async (input) => {
          // The enquiry is still sent; it just names no customer record.
          if (!(await storefrontSurfaceFor(storeId)).accounts) {
            throw new Error('the customers module is not available for this store');
          }
          return new CustomerService(customerRecords, customerToolkit, storeId as never).identify(
            input,
          );
        },
      },
      executor,
      () => randomUUID(),
      currency,
      dialect,
      undefined,
      (message) =>
        sendContactNotice(storeId, message, {
          room: noticeRoom(rateLimiter, storeId),
          settings: () => notificationsFor(storeId).noticeSettings(),
          store: () => noticeStore(storeId),
          send: (mail) => mailer.send(mail),
          brandName: () => branding.platformName,
          adminUrl,
          warn: (line) => console.warn(`WARN [Contact] ${line}`),
        }),
    );
  };
  // slow-pattern: our own configuration, never a request.
  const adminUrl = () => (process.env.WEB_PUBLIC_URL ?? 'http://localhost:5200').replace(/\/+$/, '');

  /** What an email about a store says of it. */
  const noticeStore = async (storeId: string) => {
    const [record, profile] = await Promise.all([
      tenancyRecords.findStore(storeId),
      new SqlStoreProfileRepository(query).get(storeId as never),
    ]);
    return record && profile
      ? {
          name: profile.name,
          handle: record.handle,
          contactEmail: profile.contactEmail,
          ownerEmail: record.owner?.email ?? null,
          locale: profile.defaultLocale,
          timeZone: profile.timeZone,
        }
      : null;
  };

  /** The people who can open this store now. The organisation is named: a visitor's request, which sends these, has none. */
  const peopleOf = async (storeId: string) => {
    const organizationId = (await tenancyRecords.findStore(storeId))?.organizationId;
    if (!organizationId) return [];
    const staff = await new SqlStaffRepository(query.forOrganization(organizationId)).forStore(storeId);
    return staff.filter(({ status }) => status === 'active');
  };

  /** Whether the store's address was confirmed. `mailer` is made further down and asked for later. */
  const storeEmailFor = (storeId: string) => {
    const records = new SqlNotifications(executor, dialect, storeId);
    return new StoreEmailService({
      read: () => records.readConfirmation(),
      put: (record) => records.putConfirmation(record),
      confirm: (tokenHash, email, at) => records.confirm(tokenHash, email, at),
      store: () => noticeStore(storeId),
      language: (locale) => mailLanguage(locale),
      brandName: () => branding.platformName,
      secret: () => {
        const token = generateToken(32);
        return {
          token,
          hash: hashToken(token),
          expiresAt: expiryFor('email-verification', new Date()),
          hours: Math.round(TOKEN_TTL_SECONDS['email-verification'] / 3600),
        };
      },
      hash: hashToken,
      link: (token) => `${adminUrl()}/confirm-store-email?${new URLSearchParams({ store: storeId, token })}`,
      wait: async (email) => (await mailWait('store-email-of', storeId)) || mailWait('store-email', email),
      assertMail: () => mailer.assertEnabled(),
      send: (mail) => mailer.send(mail),
      now: () => new Date(),
    });
  };

  /** The store's record, where a changed address loses its confirmation: first, so that a failure costs only that. */
  const storeProfiles = {
    get: (storeId: string) => new SqlStoreProfileRepository(query).get(storeId),
    put: async (storeId: string, next: StoreProfile) => {
      const repository = new SqlStoreProfileRepository(query);
      const before = await repository.get(storeId);
      if (storeAddress(before?.contactEmail) !== storeAddress(next.contactEmail)) {
        await new SqlNotifications(executor, dialect, storeId).forgetConfirmation();
      }
      await repository.put(storeId, next);
    },
  };

  /** The emails a store words, switches and sends to colleagues; read by the settings and by the sending. */
  const notificationsFor = (storeId: string) => {
    const records = new SqlNotifications(executor, dialect, storeId);
    return new NotificationService({
      all: () => records.all(),
      find: (name) => records.find(name),
      setEnabled: (name, enabled) => records.setEnabled(name, enabled),
      saveSource: (name, source, expected) => records.saveSource(name, source, expected),
      recipients: () => records.recipients(),
      addRecipient: (userId) => records.addRecipient(userId),
      removeRecipient: (userId) => records.removeRecipient(userId),
      confirmed: async () => {
        const [people, store] = await Promise.all([peopleOf(storeId), noticeStore(storeId)]);
        const [accounts, own] = await Promise.all([
          new SqlStaffRepository(query).confirmedAddresses(people.map(({ userId }) => userId)),
          storeEmailFor(storeId).confirmed(store?.contactEmail ?? null),
        ]);
        return new Set([...accounts, ...(own ? [own] : [])].map((email) => email.toLowerCase()));
      },
      // Asked of the roles each time: these emails hold what `store.messages.read` guards.
      readers: async () => {
        const people = await peopleOf(storeId);
        const may = await Promise.all(
          people.map(async ({ userId }) =>
            (await identity.permissionsFor(userId as UserId, storeId as StoreId)).includes('store.messages.read')),
        );
        return people.filter((_person, at) => may[at]).map(({ userId, email, name }) => ({ userId, email, name }));
      },
      store: () => noticeStore(storeId),
      language: (locale) => mailLanguage(locale),
      brandName: () => branding.platformName,
      adminUrl,
      now: () => new Date(),
      warn: (line) => console.warn(`WARN [Notifications] store ${storeId}: ${line}`),
    });
  };

  // `mailer` is made further down; both are asked for only once requests arrive.
  const contactMessages = new SqlMessageStatus(query, (id) => forgetContactNotice(id, (one) => mailer.forget(one)));

  /**
   * The theme editor, assembled.
   *
   * `sessionFor` answers "which theme is this merchant editing, and what does
   * it declare" — the theme, its parsed schemas, its templates, and where the
   * preview points. `publish` is the model from `PublishService`: check it
   * renders, write an immutable version, move the pointer.
   *
   * A theme with no versions yet falls back to its `sourceRef` directory, so
   * the development path of "drop a theme in a folder" keeps working and the
   * first publish is what starts the version history.
   */
  /**
   * Anchored to the install, not to the working directory.
   *
   * `theme` sits at the repository root, so a process started in `apps/api` —
   * which is what `pnpm --filter` does — looked for `apps/api/theme`, found
   * nothing, and answered every storefront request with "This theme is
   * incomplete". CI stayed green throughout, because the cart tests probe for a
   * live storefront and SKIP themselves when it does not answer.
   */
  const themeRoot = resolveFromInstall(process.env.DF_THEME_ROOT ?? 'theme');

  const themeVersions = new FilesystemThemeVersionStore(`${themeRoot}/.versions`);
  const drafts = new SqlDraftStore(executor, () => randomUUID(), dialect);

  const editorService = new EditorService(drafts, () => randomUUID().slice(0, 8));

  const themeSourceFor = (theme: { id: string; versionRef: string }) => {
    if (/^v_[0-9a-f]{16}$/.test(theme.versionRef)) {
      return themeVersions.sourceFor(theme.id, theme.versionRef);
    }
    // It names the directory a theme's files are then held inside, so a row
    // that climbed would take the wall with it. The storefront's resolver
    // refuses one; the editor and the file usage scan come straight here.
    if (!/^[A-Za-z0-9][\w.-]*$/.test(theme.versionRef)) {
      throw new Error(`Unusable theme reference on theme "${theme.id}"`);
    }
    return new FilesystemThemeSource(`${themeRoot}/${theme.versionRef}`);
  };

  /**
   * Who shows a file, for the media library's "used in" and its delete warning.
   *
   * Content answers from the declared resources; themes from their own JSON,
   * which is where an image setting is kept.
   */
  const contentUsage = usageSpecsFrom(
    registry.enabled().flatMap((entry) => entry.manifest.entities ?? []),
    registry.resources().map((entry) => entry.item),
  );
  /** What may point at an entry through a field, and show it. */
  const entryUsers = contentUsage
    .filter(({ kind }) => ['post', 'page', 'blog', 'metaobject'].includes(kind))
    .map((spec) => new SqlFileUsageSource(executor, dialect, spec));
  fileUsageSources.push(
    ...[...contentUsage, PREFERENCES_USAGE, SHOP_USAGE].map((spec) => new SqlFileUsageSource(executor, dialect, spec)),
    new ThemeFileUsageSource(
      executor,
      dialect,
      (storeId) =>
        withRequestContext(storefrontContext(storeId), () =>
          new SqlThemeRepository(executor, dialect, () => randomUUID()).all(),
        ),
      themeSourceFor,
    ),
  );

  /**
   * Themes are rendered and checked on threads that can be stopped. The reason
   * is in `render-isolation.ts`; a thread has none of its own.
   */
  const renderPool = new RenderPool({
    file: join(__dirname, 'render-thread.js'),
    threads: renderThreadsFrom(process.env, availableParallelism(), config.env === 'production'),
    limitMs: 2_500,
  });
  const themeChecks = options.renderWatch ? undefined : threadedThemeChecks(renderPool);

  /** Previews, the theme library, and the theme a new store opens with. */
  const themeWorkbench = new ThemeWorkbench({
    executor,
    dialect,
    versions: themeVersions,
    drafts,
    editor: editorService,
    sourceFor: themeSourceFor,
    ...(themeChecks ? { checks: themeChecks } : {}),
    secret: sessionSecret,
    defaultTheme: {
      name: 'Folio',
      source: new FilesystemThemeSource(
        resolveFromInstall(process.env.DF_DEFAULT_THEME ?? 'tools/platform-cli/blog-theme'),
      ),
    },
    announce: async (event) => {
      await events.emit(event.type, event.payload);
    },
  });

  /**
   * A new store is a working website at once.
   *
   * The bus waits for this before the store is answered for, and a failure here
   * is logged rather than losing the store that was just created.
   */
  events.subscribe<{ storeId: string }>('storefront', AUTH_EVENTS.tenantCreated, async ({ payload }) => {
    await withRequestContext(storefrontContext(payload.storeId), () => themeWorkbench.provideDefault());
  });

  /**
   * The names another platform uses, and ours.
   *
   * Read once at boot from the config that ships with the platform. Re-reading
   * it per upload would make a theme's verdict depend on when it happened to be
   * uploaded, and two merchants installing the same archive could get different
   * answers.
   */
  const compatMap = resolveCompatMap(
    JSON.parse(
      // Resolved from this module's own location, so it works from `dist`
      // as well as from a test importing the source.
      readFileSync(join(__dirname, 'storefront/config/theme-compat.json'), 'utf8'),
    ),
    branding.slug,
  );

  /**
   * The suffix every store's storefront lives under.
   *
   * ONE value, read by both the resolver that turns an incoming Host header
   * into a store and the editor that builds the preview URL. When they were
   * allowed to differ, the editor pointed at a host the resolver did not
   * recognise and the preview 404ed on a store that was working.
   *
   * Overridable because development has no DNS for `stores.deservefirst.example`
   * — with `DF_STOREFRONT_HOST=localhost` the preview loads
   * `http://demo.localhost:5100/`, and browsers resolve every `*.localhost`
   * label to the loopback address without anything in `/etc/hosts`.
   */
  const storefrontHostSuffix = process.env.DF_STOREFRONT_HOST ?? branding.domains.storefront;
  const storefrontScheme = (process.env.DF_STOREFRONT_SCHEME ?? 'https') as 'http' | 'https';
  const storefrontPort = process.env.DF_STOREFRONT_PORT
    ? Number(process.env.DF_STOREFRONT_PORT)
    : null;

  /**
   * One preview URL, or the reason there is not one.
   *
   * Runs inside the store's context, so the sample record it picks can only
   * ever be that store's own.
   */
  const previewFor = async (
    storeId: string,
    themeId: string,
    templatePath: string,
    resource?: string,
    designMode = true,
    themePaths: Iterable<string> = [],
  ): Promise<{ url: string | null; needs: string | null; previewable: boolean; hidden?: boolean; contentType?: string }> => {
    const target = previewTargetFor(templatePath);

    if (!target.previewable) return { url: null, needs: null, previewable: false };

    let path = target.path;
    let hidden = false;
    let contentToken: string | null = null;
    let contentType: string | undefined;
    if (path === null && target.needs) {
      // One a visitor could open when there is one. A draft or a scheduled post
      // is shown through a signed link, as it would be from its own editor.
      const entry =
        target.needs === 'entry'
          ? await sampleEntry(new Query(executor, dialect, { storeScopedTables: [] }), storeId, templatePath, themePaths, resource)
          : null;
      const sample =
        target.needs === 'entry'
          ? entry && { id: entry.id, handle: entry.path, published: entry.published }
          : await new SqlEditorResources(executor, dialect).sample(target.needs as never, resource);
      contentType = entry?.type;
      const resolved = previewTargetFor(templatePath, sample ? sample.handle : null);
      path = resolved.path;
      if (sample && !sample.published) {
        hidden = true;
        if (target.needs === 'page' || target.needs === 'article' || target.needs === 'entry') {
          contentToken = signContentPreview(sessionSecret, { storeId, kind: target.needs, id: sample.id }).token;
        }
      }
      if (path === null) return { url: null, needs: target.needs, previewable: true };
    }
    if (path === null) return { url: null, needs: null, previewable: false };

    const row = await storeRow<{ handle: string }>(storeId, 'handle');
    const handle = row ? String(row.handle) : null;
    if (!handle) return { url: null, needs: null, previewable: false };

    return {
      url: previewUrlFor({
        origin: storefrontOriginFor({
          handle,
          storefrontHost: storefrontHostSuffix,
          scheme: storefrontScheme,
          port: storefrontPort,
        }),
        path,
        themeId,
        token: themeWorkbench.previewToken(storeId, themeId),
        contentToken,
        suffix: suffixOf(templatePath),
        designMode,
      }),
      needs: null,
      previewable: true,
      hidden,
      ...(contentType ? { contentType } : {}),
    };
  };

  /**
   * The page templates a merchant may open, in the order they are offered.
   *
   * A store with no catalogue has no product page to design, so those templates
   * are left out rather than opened onto a page that answers 404.
   */
  const templatesFor = async (storeId: string, manifest: Iterable<string>) => {
    const off = new Set<string>();
    for (const moduleId of new Set(Object.values(TEMPLATE_MODULES))) {
      const on =
        (registry.get(moduleId)?.enabled ?? false) &&
        (await moduleState.isEnabledForStore(storeId as never, moduleId));
      if (!on) off.add(moduleId);
    }
    return templatesInOrder(manifest, (type) => !off.has(TEMPLATE_MODULES[type] ?? ''));
  };

  const editorServices = {
    editor: editorService,

    sessionFor: async (storeId: string, themeId?: string, locale?: string) => {
      const repository = new SqlThemeRepository(executor, dialect, () => randomUUID());
      const themes = await withRequestContext(storefrontContext(storeId), () => repository.all());

      const theme = themeId
        ? themes.find((entry) => entry.id === themeId)
        : (themes.find((entry) => entry.role === 'main') ?? themes[0]);
      if (!theme) throw new EditorError('not_found', 'This store has no such theme to edit.');

      const source = themeSourceFor(theme);
      const schemas = await ThemeSchemas.read(source, locale);
      // A template created here and not saved yet is a template all the same.
      const unsaved = await withRequestContext(storefrontContext(storeId), () => drafts.pending(theme.id));
      const manifest = new Set([...(await source.manifest()), ...unsaved]);
      const groups = await Promise.all(
        [...manifest]
          .filter((path) => documentKindOf(path) === 'group')
          .sort()
          .map(async (path) => {
            const file = readThemeJson((await source.read(path)) ?? '{}') as { name?: string; type?: string };
            return {
              path,
              type: file.type ?? '',
              name: schemas.label(file.name ?? path.replace(/^sections\/|\.json$/g, '')),
            };
          }),
      );

      return {
        session: { themeId: theme.id, source, baseVersion: baseVersionOf(theme.versionRef) },
        schemas,
        theme: { name: theme.name, role: theme.role },
        groups,
        templates: await templatesFor(storeId, manifest),
        /**
         * Where the preview frame points, for the template being edited.
         *
         * ABSOLUTE, onto the store's own storefront host. It used to be a bare
         * `/store/preview?...`, which the browser resolved against the ADMIN
         * origin, where it collided with the admin's `/store/[handle]` route
         * and rendered the store picker inside the editor — a preview showing
         * the admin, which looks enough like a page to be believed.
         *
         * Async because a template that names a record needs one: `product.json`
         * previews at `/products/{handle}`, and which product is a question for
         * the database. When there is none, this returns no URL and says what
         * is missing rather than falling back to the home page, which renders a
         * different template.
         */
        previewUrl: (templatePath: string, resource?: string) =>
          withRequestContext(storefrontContext(storeId), () =>
            previewFor(storeId, theme.id, templatePath, resource, true, manifest),
          ),
      };
    },

    /**
     * Records a setting can point at.
     *
     * Store-scoped by the ambient context like every other read here, so the
     * picker can only ever offer this store's own records.
     */
    searchResources: async (type: never, term: string) =>
      withRequestContext(storefrontContext(requireStoreContext('storefront.editor').storeId), () =>
        new SqlEditorResources(executor, dialect).search(type, term),
      ),

    /**
     * Installing a theme from an archive.
     *
     * The compatibility map is read once at boot rather than per upload: it is
     * a config file that ships with the platform, and re-reading it for every
     * install would make a theme's verdict depend on when it was uploaded.
     */
    listThemes: async (storeId: string) =>
      withRequestContext(storefrontContext(storeId), async () => {
        const repository = new SqlThemeRepository(executor, dialect, () => randomUUID());
        const themes = await repository.all();
        // Live first: it is the one a merchant is looking for, and the one
        // whose name they need to be sure about before publishing another.
        return [...themes].sort((a, b) => (a.role === 'main' ? -1 : b.role === 'main' ? 1 : 0));
      }),

    storefrontUrl: (storeId: string) => storefrontUrlFor(storeId, '/'),

    installTheme: async (storeId: string, archive: Buffer, name?: string) =>
      withRequestContext(storefrontContext(storeId), () => {
        const repository = new SqlThemeRepository(executor, dialect, () => randomUUID());
        return new ThemeInstallService(
          themeVersions,
          repository,
          compatMap,
          () => `thm_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
          undefined,
          themeChecks,
        ).install(archive, name);
      }),

    pickContent: async (type: never, pick: never, asked: { words: string } | { names: readonly string[] }) => {
      const picker = new SqlEditorContent(
        new Query(executor, dialect, { storeScopedTables: [] }),
        String(requireStoreContext('storefront.editor').storeId),
      );
      return 'names' in asked ? picker.resolve(type, pick, asked.names) : picker.search(type, pick, asked.words);
    },

    resolveResources: async (type: never, handles: readonly string[]) =>
      withRequestContext(storefrontContext(requireStoreContext('storefront.editor').storeId), () =>
        new SqlEditorResources(executor, dialect).resolve(type, handles),
      ),

    publish: async (storeId: string, themeId: string, acceptErrors: boolean) => {
      await withRequestContext(storefrontContext(storeId), async () => {
        const repository = new SqlThemeRepository(executor, dialect, () => randomUUID());
        const theme = (await repository.all()).find((entry) => entry.id === themeId);
        if (!theme) throw new PublishError('not_found', 'That theme no longer exists.');

        const publisher = new PublishService(repository, themeVersions, drafts, async (event) => {
          await events.emit(event.type, event.payload);
        }, themeChecks);

        /**
         * Publishing means two different things, and the merchant means both.
         *
         * With unsaved edits it means "write them into the live theme". With
         * none — which is every freshly installed theme — it means "make this
         * one live". The service keeps them apart because their preconditions
         * differ; the button does not, because to whoever pressed it there is
         * one intention.
         *
         * Tried in that order so an editor session with drafts never silently
         * promotes a theme instead of saving the work in front of them.
         */
        try {
          await publisher.publish({ themeId: theme.id, source: themeSourceFor(theme) }, acceptErrors);
        } catch (error) {
          if (error instanceof PublishError && error.code === 'nothing_to_publish') {
            await publisher.makeLive(theme.id, themeSourceFor(theme), acceptErrors);
            return;
          }
          throw error;
        }
      });
    },
  };

  /**
   * Connecting a hostname to a store.
   *
   * Built per request rather than once, because the repository reads the store
   * from the ambient context — a single shared instance would answer for
   * whichever store happened to construct it, which is the whole class of bug
   * tenant context exists to prevent.
   *
   * The platform's own hostnames are passed in so `normaliseDomain` can refuse
   * them: `admin.<platform>` attached to a merchant's store would let them
   * serve their own markup from the admin's origin.
   */
  const domainTarget = {
    // Nothing to stand in for these: a merchant would put it at their registrar.
    cname: process.env.DF_DOMAIN_CNAME?.trim() || null,
    ipv4: process.env.DF_DOMAIN_IPV4?.trim() || null,
  };
  const dnsProbe = new NodeDnsProbe({
    timeoutMs: Number(process.env.DF_DNS_TIMEOUT_MS ?? 5_000),
    servers: process.env.DF_DNS_SERVERS?.split(',').filter(Boolean),
  });

  /** A storefront path as a full address on this store's own host. */
  const storefrontOriginOf = (handle: string): string => storefrontOriginFor({
    handle,
    storefrontHost: storefrontHostSuffix,
    scheme: storefrontScheme,
    port: storefrontPort,
  });

  const storefrontUrlFor = async (storeId: string, path: string): Promise<string | null> => {
    const row = await storeRow<{ handle: string }>(storeId, 'handle');
    return row?.handle ? `${storefrontOriginOf(String(row.handle))}${path}` : null;
  };

  const domainServiceFor = () =>
    new DomainService(
      new SqlDomainRepository(executor, dialect, () => `dom_${randomUUID()}`),
      dnsProbe,
      domainTarget,
      Object.values(branding.domains),
      // Long and unguessable: a token somebody could predict would let them
      // publish it under a domain before the real owner did.
      () => randomUUID().replace(/-/g, ''),
    );

  /**
   * Rendered pages, kept between requests.
   *
   * In-process, which is correct on one node and wrong on four: a publish
   * received by one node leaves the other three serving the old theme until
   * their entries expire. That is why the TTL is a minute rather than an hour,
   * and why `PageCache` is a port — the shared implementation replaces this one
   * without the storefront noticing.
   */
  const pageCache = new MemoryPageCache({
    maxBytes: Number(process.env.DF_PAGE_CACHE_BYTES ?? 64 * 1024 * 1024),
  });

  /**
   * Comments follow their post: gone with it, and refiled when it moves.
   */
  for (const [eventType, follow] of [
    [CONTENT_EVENTS.blogPostDeleted, (postId: string) => commentService.removeForPost(postId)],
    [CONTENT_EVENTS.blogPostUpdated, (postId: string, blogId: string) => commentService.refile(postId, blogId)],
  ] as const) {
    events.subscribe('content', eventType, async (envelope) => {
      const { postId, blogId } = envelope.payload as { postId?: unknown; blogId?: unknown };
      if (typeof postId === 'string' && typeof blogId === 'string') await follow(postId, blogId);
    });
  }

  /**
   * Comments are the one thing cleared by announcement: a stranger writes them,
   * and most change no page (`CLEARED_BY_EVENT`).
   */
  for (const eventType of Object.values(CLEARED_BY_EVENT).flat()) {
    events.subscribe('storefront', eventType, async (envelope) => {
      if (!envelope.storeId) return;
      await pageCache.invalidateStore(envelope.storeId);
      await isolation.forgetPages(envelope.storeId);
    });
  }

  /**
   * A renamed product leaves a redirect behind, like a renamed page.
   *
   * `product-service.ts` has said "the SEO toolkit records the 301 from the
   * event" since it was written, and the event has carried `previousHandle` all
   * along — but nothing was subscribed to it. So renaming a page was safe and
   * renaming a PRODUCT silently broke every link to it: the search results, the
   * ad, the customer's bookmark. Products are the most-linked thing in a store,
   * which makes this the more expensive half of the same gap.
   *
   * Here rather than in the catalog module because the storefront owns
   * `url_redirects`; catalog announces a rename and does not need to know that
   * anybody cares (§4.6, R13).
   */
  events.subscribe('storefront', CATALOG_EVENTS.productUpdated, async (envelope) => {
    // Most updates are not renames, and the payload is untyped by the time it
    // arrives here. Both decisions live in the domain, where a test can see
    // them.
    const redirect = redirectForRenameEvent({
      storeId: envelope.storeId,
      payload: envelope.payload,
      urlSegment: 'products',
      now: new Date(),
    });
    if (redirect) await urlRedirects.recordFor(envelope.storeId as string, redirect);
  });

  /**
   * The same promise for a post and for a blog (**B10-006**).
   *
   * A post's address needs its blog's handle, which no event carries and only a
   * read can answer, so the working-out is a class rather than a pure function.
   */
  const entryAddressMoves = new EntryAddressMoves(executor, dialect, async (storeId) => (await localesOf(storeId)).slice(1));
  const blogAddressMoves = new BlogAddressMoves(executor, dialect, async (storeId) =>
    (await localesOf(storeId)).slice(1),
  );
  events.subscribe('storefront', CONTENT_EVENTS.blogPostUpdated, async (envelope) => {
    await blogAddressMoves.postUpdated(envelope.storeId, envelope.payload);
  });
  events.subscribe('storefront', CONTENT_EVENTS.blogUpdated, async (envelope) => {
    await blogAddressMoves.blogUpdated(envelope.storeId, envelope.payload);
  });
  events.subscribe('storefront', CONTENT_EVENTS.entryUpdated, async (envelope) => {
    await entryAddressMoves.entryUpdated(envelope.storeId, envelope.payload);
  });
  events.subscribe('storefront', CONTENT_EVENTS.definitionUpdated, async (envelope) => {
    await entryAddressMoves.typeUpdated(envelope.storeId, envelope.payload);
  });

  /** How the redirects report asks what a visitor would find. */
  const redirectTargets = (): RedirectTargetLookup => {
    const data = new SqlStorefrontData(executor, storefrontHostSuffix, dialect);
    let known: Promise<StoreLanguages> | null = null;
    const languages = () =>
      (known ??= data.shop().then((shop) => {
        const locales = shop.enabledLocales ?? [];
        return { locales, defaultLocale: locales[0] ?? 'en' };
      }));
    const lookup = (source: StorefrontData): RedirectTargetLookup => ({
      productByHandle: (handle) => source.productByHandle(handle),
      collectionByHandle: (handle) => source.collectionByHandle(handle),
      pageByHandle: (handle) => source.pageByHandle(handle),
      blogByHandle: (handle) => source.blogByHandle(handle),
      articleByHandle: (blog, handle) => source.articleByHandle(blog, handle),
      contentTypeAt: (address) => source.contentTypeAt(address),
      entryAt: (typeId, handle) => source.entryAt(typeId, handle),
    });
    return {
      ...lookup(data),
      languages,
      ownHosts: async () => {
        const [shop, domains] = await Promise.all([
          data.shop(),
          new SqlDomainRepository(executor, dialect, () => `dom_${randomUUID()}`).all(),
        ]);
        return [shop.domain, ...domains.map((domain) => domain.host)];
      },
      inLocale: (locale, defaultLocale) => lookup(translatedData(data, locale, defaultLocale)),
    };
  };

  /** What a merchant set for the store as a whole, read by both sides. */
  const preferencesFor = (storeId: string) =>
    new PreferencesService({
      read: () => new SqlPreferences(executor, dialect, storeId).read(),
      write: (next) => new SqlPreferences(executor, dialect, storeId).write(next),
      file: (id) => makeFileService(storeId).get(id),
      changed: async () => {
        await events.emit(STOREFRONT_EVENTS.preferencesUpdated, {});
      },
    });

  /** What a store asks its visitors about cookies. */
  const privacyFor = (storeId: string) =>
    new PrivacyService({
      read: () => new SqlVisitorPrivacy(executor, dialect, storeId).read(),
      write: (next) => new SqlVisitorPrivacy(executor, dialect, storeId).write(next),
      changed: async () => {
        await events.emit(STOREFRONT_EVENTS.privacyChanged, {});
      },
    });
  const pixelsFor = (storeId: string) => {
    const pixels = new SqlPixels(executor, dialect, storeId);
    return new PixelService({
      newId: () => `pxl_${randomUUID()}`,
      all: () => pixels.all(),
      byId: (id) => pixels.byId(id),
      partner: () => {
        const context = getRequestContext();
        return context?.accessType === 'partner' ? (context.partnerId ?? null) : null;
      },
      insert: (pixel) => pixels.insert(pixel),
      update: (next) => pixels.update(next),
      remove: (id) => pixels.remove(id),
      changed: async ({ id, connected }) => {
        await events.emit(STOREFRONT_EVENTS.pixelChanged, { id, connected });
      },
    });
  };

  /** Whether a store is open, and its password. The storefront reads the row itself. */
  const accessFor = (storeId: string) =>
    new AccessService({
      read: () => new SqlStorefrontAccess(executor, dialect, storeId).read(),
      write: (next) => new SqlStorefrontAccess(executor, dialect, storeId).write(next),
      hash: hashPassword,
      changed: async (change) => {
        await storefront.forgetStore(storeId);
        await events.emit(STOREFRONT_EVENTS.accessChanged, change);
      },
    });
  // A new store is private, and says so in a row: the migration opens only the
  // stores that have none.
  events.subscribe('storefront', 'auth.tenant.created', async (envelope) => {
    const { storeId } = envelope.payload as { storeId: string };
    await withRequestContext(jobContext(storeId), async () => {
      const access = new SqlStorefrontAccess(executor, dialect, storeId);
      if (!(await access.read())) await access.write({ ...NEVER_OPENED, version: 1 });
    });
  });

  /**
   * What a store offers a customer at checkout.
   *
   * Reads the merchant's own configuration. Everything here is a list that a
   * carrier or payment APP joins later — `rates` gains UPS, `methods` gains
   * Stripe — without this function changing shape, which is the whole reason
   * first-party methods were built as providers rather than beside them.
   */
  const safeJson = (value: string): unknown => {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  };

  /** A JSON country column as codes, ignoring anything that is not one. */
  const parseCountryList = (value: unknown): string[] => {
    const raw = typeof value === 'string' ? safeJson(value) : value;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((entry) => String(entry ?? '').trim().toUpperCase())
      .filter((entry) => /^[A-Z]{2}$/.test(entry));
  };

  const storeOfferingFor = (storeId: string, currency: string) => ({
    rates: async () => {
      const rows = await query
        .forStore(storeId)
        .table<Record<string, unknown>>('offline_shipping_rates')
        .whereNull('deleted_at')
        .get();
      return rows.map((row) => ({
        id: String(row.id),
        code: String(row.code ?? ''),
        name: String(row.name ?? ''),
        description: String(row.description ?? ''),
        basis: String(row.basis ?? 'flat') as never,
        // Empty means "rest of world" — see the note on OfflineRate.countries.
        countries: parseCountryList(row.countries),
        priceMinor: Number(row.price_amount_minor ?? 0),
        min: row.min_value === null || row.min_value === undefined ? null : Number(row.min_value),
        max: row.max_value === null || row.max_value === undefined ? null : Number(row.max_value),
        active: row.active === 1 || row.active === true,
      }));
    },

    methods: async () => {
      const rows = await query
        .forStore(storeId)
        .table<Record<string, unknown>>('offline_payment_methods')
        .whereNull('deleted_at')
        .get();
      return rows.map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        instructions: String(row.instructions ?? ''),
        requiresApproval: row.requires_approval === 1 || row.requires_approval === true,
        active: row.active === 1 || row.active === true,
      }));
    },

    taxMode: async () =>
      (((await settings.get('taxMode', storeId as never)).value as string) ?? 'none') as
        | 'none'
        | 'provider',

    /**
     * The draft request behind a cart token — only if it has something in it.
     *
     * An empty basket producing a checkout would give a customer a page with a
     * "place order" button and nothing to order.
     */
    requestForCart: async (cartToken: string) => {
      const row = await query
        .forStore(storeId)
        .table<Record<string, unknown>>('requests')
        .select('id', 'currency', 'line_count')
        .where('handle', cartToken)
        // A cart is a DRAFT request; a submitted one is somebody's quote.
        .where('status', 'draft')
        .whereNull('deleted_at')
        .first();
      if (!row || Number(row.line_count ?? 0) === 0) return null;
      return { id: String(row.id), currency: String(row.currency ?? currency) };
    },

    lineDetails: async (checkoutId: string) => {
      const rows = await query
        .forStore(storeId)
        .table<Record<string, unknown>>('checkout_lines')
        .select('variant_id', 'product_id', 'title', 'sku')
        .where('checkout_id', checkoutId)
        .whereNull('deleted_at')
        .get();
      return rows.map((row) => ({
        variantId: String(row.variant_id ?? ''),
        productId: String(row.product_id ?? ''),
        title: String(row.title ?? ''),
        sku: (row.sku as string | null) ?? null,
      }));
    },
  });

  /**
   * The kept pages have a cache of their own: publishing a theme empties the
   * other one, and a theme just published is exactly when one is needed.
   */
  const isolation = new RenderIsolation(
    renderPool,
    new MemoryPageCache({ maxBytes: 32 * 1024 * 1024 }),
  );

  const storefront = new StorefrontHandler(
    new SqlStoreResolver(
      executor,
      {
        submissionsFor: storefrontSubmissionsFor,
        commentsFor: (storeId) => storefrontCommentsFor(storeId, commentService, hashCommentIp),
        /**
         * The checkout, built per store like everything else here.
         *
         * The offering it reads — rates, payment methods, tax mode — is the
         * merchant's own configuration. Carrier and payment APPS join those
         * lists later without this wiring changing, which is the point of the
         * provider model.
         */
        checkoutFor: (storeId, currency) =>
          new SqlStorefrontCheckout(
            new SqlCheckoutRepository(query),
            new SqlOrderRepository(executor, dialect),
            storeOfferingFor(storeId, currency),
            // The same service the admin uses: one answer to "does this code
            // apply", and the one the shopper gets is the one that matters.
            discountService,
            /**
             * And the same gift-card service the admin uses, for the same
             * reason — the balance a merchant sees and the balance a shopper
             * spends have to be one number.
             */
            giftCardService,
          ),
        // The same function the editor uses. Two copies of this disagreed the
        // moment versions existed, and a successful publish 500'd the store.
        themeSourceFor,
        fileUrl: storageUrlFor,
        storefrontHost: storefrontHostSuffix,
        // Filesystem themes are the development path; object storage is the
        // production one and is not built yet, so a store configured for it
        // resolves to nothing rather than to a page missing every section.
        themeRoot,
      },
      () => Date.now(),
      dialect,
    ),
    {
      ...(options.renderWatch ? { renderWatch: options.renderWatch } : { isolation }),
      isOpen: (storeId) => moduleState.isEnabledForStore(storeId as StoreId, 'storefront'),
      previewFor: (storeId, query) => themeWorkbench.previewFor(storeId, query),
      sectionIdPrefix: compatMap.sectionWrapper?.idPrefix ?? '',

      // A section failure explains itself in the markup outside production,
      // where it is exactly what a theme developer needs and exactly what a
      // customer must never see.
      explainFailures: config.env !== 'production',
      linklists: (path, language, leads) => loadLinklists(menuTargets, path, language, leads),
      connectedHosts: async () =>
        (await new SqlDomainRepository(executor, dialect, () => `dom_${randomUUID()}`).all()).map(({ host }) => host),
      openContentPreview: (storeId, token) => openContentPreview(sessionSecret, storeId, token),

      /**
       * A CSP, on by default because a storefront renders untrusted third-party
       * code on a merchant's domain.
       *
       * `DF_CSP_ENFORCE` makes browsers block rather than report. The settings
       * a new install copies (`.env.example`) turn it on; an upgraded one keeps
       * reporting until its operator does, because a theme with inline scripts
       * of its own may need changing first.
       */
      csp: {
        enabled: process.env.DF_CSP !== 'off',
        enforce: process.env.DF_CSP_ENFORCE === 'true',
        reportUri: process.env.DF_CSP_REPORT_URI ?? null,
        fileHosts: [new URL(storageConfig.publicBaseUrl).origin],
      },

      /**
       * The admin frames a storefront to preview a theme, which is why
       * X-Frame-Options is absent: it cannot express this.
       *
       * `DF_ADMIN_ORIGIN` names the admin as a BROWSER reaches it, which in
       * development is `http://localhost:5200` and not the production hostname.
       * Without it the editor's preview is refused the moment CSP is enforced —
       * and the report-only header already said so, on every load, while the
       * frame kept working and nobody looked.
       */
      // From `config/theme-compat.json`, like the aliases: the name of the
      // global a theme written elsewhere expects, and what we answer on it.
      themeGlobal: compatMap.globalObject,

      frameAncestors: [
        `https://${branding.domains.admin}`,
        ...(process.env.DF_ADMIN_ORIGIN ? [process.env.DF_ADMIN_ORIGIN] : []),
        "'self'",
      ],

      surfaceFor: storefrontSurfaceFor,
      accessFor: async (storeId) =>
        (await new SqlStorefrontAccess(executor, dialect, storeId).read()) ?? NEVER_OPENED,
      visits: {
        secret: sessionSecret,
        verify: verifyPassword,
        limit: (key) => rateLimiter.check(key, rateLimitBuckets.storefrontPassword),
        refund: (key) => rateLimiter.refund(key, rateLimitBuckets.storefrontPassword),
      },
      preferencesFor: (storeId) => preferencesFor(storeId).get(),
      privacyFor: async (storeId) => {
        const [settings, pixels] = await Promise.all([
          privacyFor(storeId).get(),
          new SqlPixels(executor, dialect, storeId).connected(),
        ]);
        return { settings, pixels };
      },
      pixelFor: (storeId, id) => new SqlPixels(executor, dialect, storeId).byId(id),
      submissionLimit: (key) => rateLimiter.check(key, rateLimitBuckets.storefrontSubmission),
      commentLimit: (key) => rateLimiter.check(key, rateLimitBuckets.storefrontComment),

      pageCache,
      currentFiles: async (storeId, text, isPage) => {
        let files: readonly StoredFile[] = [];
        let deleted: ReadonlySet<string> = new Set();
        const current = await withCurrentVersions(text, storeId, async (ids) => {
          ({ files, deleted } = await new SqlFileRepository(executor, storeId, dialect).onPage(ids));
          return new Map(files.flatMap((file) => (file.contentVersion ? [[file.id, file.contentVersion]] : [])));
        });
        if (!isPage) return current;
        const page = withoutDeletedPictures(current, storeId, deleted);
        return files.length === 0 ? page : withPictureSizes(page, storeId, new Map(files.map((file) => [file.id, file])), fileDelivery.resizes);
      },
      pageCacheTtlSeconds: Number(process.env.DF_PAGE_CACHE_TTL ?? 60),

      /**
       * The URL schemes other platforms use for a theme's internal links.
       *
       * From the same compatibility table the installer checks against, so a
       * theme this platform agrees to install is one whose links it can also
       * resolve.
       */
      linkSchemes: compatMap.linkSchemes,
      propertyAliases: compatMap.properties,
    },
  );
  publicSite = storefront;

  // Which theme is live is remembered for seconds. A render thread reads it
  // again at once, and a problem must be put down to the theme that had it.
  events.subscribe('storefront', STOREFRONT_EVENTS.themePublished, async (envelope) => {
    if (envelope.storeId) await storefront.forgetStore(envelope.storeId);
  });

  /**
   * Built at boot so the "SMTP is not configured" warning lands once, with
   * everything else that starts up — not the first time somebody requests a
   * password reset and waits for a message that was never going anywhere.
   */
  const mailPorts = {
    newId: () => newRequestId(),
    now: () => new Date(),
    warn: (message: string) => console.warn(`WARN [Mailer] ${message}`),
    info: (message: string) => console.log(`INFO [Mailer] ${message}`),
  };
  /** Set below, once the service exists. The queue only needs it later. */
  let invitationService: InvitationService | null = null;
  const mailTransport = createMailTransport(mailConfigFromEnv(process.env, config.env));
  const mailMessages = new SqlMailMessageRepository(query);
  const outgoing =
    mailTransport.mode === 'smtp'
      ? new MailQueue(
          mailMessages,
          mailTransport,
          new MailSealer(sessionSecret),
          {
            ...mailPorts,
            inBackground: (work) => withRequestContext(platformContext(), work),
            onFailed: async ({ kind, metadata, code }) => {
              // `unconfirmed` may have arrived, so that invitation stays open.
              if (kind !== 'invitation' || code === 'unconfirmed') return;
              await invitationService?.emailFailed(
                metadata.organizationId as OrganizationId,
                metadata.membershipId ?? '',
              );
            },
          },
        )
      : mailTransport;
  const mailQueue = outgoing instanceof MailQueue ? outgoing : null;
  const mailer = new Mailer(outgoing, mailPorts);
  if (mailQueue) {
    // Named here rather than in a manifest: they exist only with a mail server.
    jobs.register({
      key: 'platform.mail-deliver',
      label: 'Deliver email',
      schedule: '* * * * *',
      maxAttempts: 10,
      run: () => mailQueue.tick(),
    });
    jobs.register({
      key: 'platform.mail-purge',
      label: 'Remove old email records',
      schedule: '23 3 * * *',
      maxAttempts: 10,
      run: () => mailQueue.purge(),
    });
  }

  /**
   * Email confirmation and password reset.
   *
   * Built after the mailer because it sends; the base URL is the WEB app's,
   * not the API's — a person follows these links in a browser, and pointing
   * them at the API produces a JSON error instead of a screen.
   */
  const addressProof = new SqlAddressProof(query);
  const verification = (verificationService = new VerificationService(
    verificationTokens,
    {
      findUserByEmail: async (email) => {
        const user = await identity.findUserByEmail(email);
        return user ? { id: user.id, email: user.email, locale: user.locale } : null;
      },
      findUserById: async (id) => {
        const user = await identity.findUserById(id);
        return user ? { id: user.id, email: user.email, locale: user.locale } : null;
      },
      passwordHashFor: (userId) => identity.passwordHashFor(userId),
      standingOf: (userId) => addressProof.standingOf(userId),
      heldBy: (userId) => addressProof.heldBy(userId),
      resetPassword: (link) => addressProof.reset(link),
    },
    mailer,
    {
      newId: () => randomUUID(),
      now: () => new Date(),
      baseUrl: () => process.env.WEB_PUBLIC_URL ?? 'http://localhost:5200',
      brandName: () => branding.platformName,
      mailWait,
      /**
       * Onto the bus, exactly as the auth ports do — there is no audit store
       * yet, and a second private one inside this service is how a platform
       * ends up with three.
       */
      audit: async (event) => {
        await events.emit('auth.audit', {
          action: event.action,
          userId: event.userId,
          storeId: null,
          severity: event.severity,
          at: new Date().toISOString(),
          ...event.metadata,
        });
      },
    },
  ));

  /**
   * Two-step authentication. Enrolment state is held in the service, so an
   * abandoned setup expires rather than leaving a secret on the user row that
   * nobody's authenticator knows.
   */
  const mfa = new MfaService(
    {
      findUserById: async (id) => {
        const user = await identity.findUserById(id);
        return user ? { id: user.id, email: user.email, mfaEnabled: user.mfaEnabled } : null;
      },
      passwordHashFor: (userId) => identity.passwordHashFor(userId),
      // Way in to the account itself: only for a session that still stands.
      enableMfa: (userId, input) =>
        lastingAccess.give({ account: userId }, (allowed) => identity.enableMfa(allowed, userId, input)),
      disableMfa: (userId, given, at) =>
        lastingAccess.give({ account: userId }, (allowed) => identity.disableMfa(allowed, userId, given, at)),
      replaceRecoveryCodes: (userId, hashes, given, at) =>
        lastingAccess.give({ account: userId }, (allowed) =>
          identity.replaceRecoveryCodes(allowed, userId, hashes, given, at),
        ),
    },
    {
      now: () => new Date(),
      issuer: () => branding.platformName,
      warnOfGuesses: (userId) => authPorts.warnOfGuesses(userId),
      audit: async (event) => {
        await events.emit('auth.audit', {
          action: event.action,
          userId: event.userId,
          storeId: null,
          severity: event.severity,
          at: new Date().toISOString(),
          ...event.metadata,
        });
      },
    },
  );

  /**
   * The declared jobs, wired to the services that do the work.
   *
   * Registered from the REGISTRY rather than listed here, so a module that
   * declares a job gets it run — and a module that declares one nothing
   * answers is refused loudly at boot rather than silently never running.
   */
  for (const { moduleId, item } of registry.jobs()) {
    const work = JOB_WORK[item.key];
    if (!work) {
      throw new Error(
        `The ${moduleId} module declares job "${item.key}" and nothing implements it. ` +
          'A declared job that never runs is the "installed but invisible" failure the ' +
          'manifest contract exists to prevent.',
      );
    }
    jobs.register({
      ...item,
      // Asked on every run, so a kill switch stops the schedule without a deploy.
      run: async () => {
        if (!(await moduleState.isEnabledPlatformWide(moduleId))) return;
        await runInStores(work({
          executor, query, pageService, blogPostService, metaobjectService, entryAddressMoves, entryImports, fieldIndex,
          removeLeftBehind: () =>
            makeFileService(String(requireStoreContext('files.remove-left-behind').storeId)).removeLeftBehind(),
          cleanStoredFiles: () => cleanStored(cleaningFor(String(requireStoreContext('files.clean-stored').storeId))),
        }), {
          isSuspended: isStoreSuspended,
          isAvailable: (storeId) => moduleState.isEnabledForStore(storeId as StoreId, moduleId),
          acrossStores: (task) => withRequestContext(platformContext(), task),
          within: (storeId, task) => withRequestContext(jobContext(storeId), task),
        });
      },
    });
  }

  const staffRecords = new SqlStaffAccessRepository(query, storePermissions, lastingAccess);
  /** Permissions that reach past any one store, into the organisation's own settings. */
  const isOrganizationOnly = (key: string): boolean => {
    const declared = registry.permissions().filter((entry) => entry.item.key === key);
    return declared.length > 0 && !declared.some((entry) => isStoreGrantable(entry.item));
  };
  const staffAccess = new StaffAccessService({
    records: (id) => staffRecords.records(id),
    exclusively: (id, body) => staffRecords.exclusively(id, body),
          byLink: (link, body) => staffRecords.byLink(link, body),
          takingBack: (id, body) => staffRecords.takingBack(id, body),
    invitationOf: (link) => staffRecords.invitationOf(link),
    isOrganizationOnly,
    withImplied: (held) => registry.withImplied(held),
    // The same revocation a password reset uses: one way to end a session.
    endSessions: (userId) => query.transaction((tx) => endSessionsOf(tx, userId, new Date())),
    endStoreSessions: (userId, storeIds) =>
      query.transaction((tx) => endSessionsIn(tx, userId, storeIds, new Date())),
    signOutOf: (organizationId, userId, storeIds) =>
      query.transaction((tx) => signOutOfOrganization(tx, { organizationId, userId, storeIds }, new Date())),
    partnersEnded: (links) => partnerService.linksEnded(links),
  });
  const waitingAccess = new SqlAccessReview(query, lastingAccess, partnerRecords);
  const accessReview = new AccessReviewService({
    waitingFor: (userId) => waitingAccess.waitingFor(userId),
    pausedSeatsOf: (userId) => waitingAccess.pausedSeatsOf(userId),
    letBackIn: (reviewer, ids) => waitingAccess.letBackIn(reviewer, ids),
    endPerson: (reviewer, entry) => waitingAccess.endPerson(reviewer, entry),
    endAddress: (entry) => waitingAccess.endAddress(entry),
    endAppAddresses: (entry) => waitingAccess.endAppAddresses(entry),
    uninstall: (appId, storeId) => appService.uninstall(appId, storeId as never),
    endPartner: async (storeId, linkId) => {
      await partnerService.decideStoreAccess(storeId as never, linkId, { grant: false }, { anySeat: true });
    },
    audit: async ({ action, userId, metadata }) => {
      await events.emit('auth.audit', {
        action, userId, storeId: null, severity: 'warning', at: new Date().toISOString(), ...metadata,
      });
    },
  });

  return {
    jobs,
    listRefinements: {
      'content:pages': (list) => fieldLists.refine({ kind: 'page' }, list),
    },
    mailMessages,
    hooks,
    adCampaigns,
    ads: adService,
    partnerLeads,
    storage: { provider: storageProvider, config: storageConfig, delivery: fileDelivery },
    /**
     * Built per organisation, like every other scoped service here: a catalog
     * belongs to one partner, and a repository constructed outside that scope
     * would edit whichever organisation happened to build it.
     */
    catalogsFor: (organizationId: string) =>
      new CatalogService(new SqlCatalogRepository(executor, organizationId, dialect)),
    /**
     * Reads the same lists the three screens already read, filtered in memory.
     *
     * No index: at this size a partner's stores, apps and catalogs are a few
     * rows each, and an index would be a second copy of the truth to keep
     * synchronised. The day one of these is too big to hold is the day a search
     * provider earns its keep.
     */
    organizations: new SqlOrganizationRepository(query),
    devices: new DeviceService(new SqlDeviceRecords(lastingAccess, sessions), {
      now: () => new Date(),
      newId: () => randomUUID(),
      findUserById: (id) => identity.findUserById(id),
      passwordHashFor: (id) => identity.passwordHashFor(id),
      // Not waited for: the password is changed, whether or not a letter goes out.
      tellPasswordChanged: (id) => {
        void verification.tellPasswordChanged(id).catch((error: unknown) => {
          console.error('[security] The letter about a changed password was not sent.', error);
        });
      },
      audit: (event) => authPorts.audit({ ...event, storeId: null }),
    }),
    account: new AccountService({
      findUserById: (id) => identity.findUserById(id),
      updateProfile: (id, changes) => identity.updateProfile(id, changes),
      named: async (id, name) => {
        for (const { store } of await identity.membershipsFor(id)) {
          if ((await nameAuthor(query, store.id, id, name)) > 0) {
            await pageCache.invalidateStore(store.id);
          }
        }
      },
    }),
    /**
     * Roles an organisation writes for itself. Shares the invitation
     * repository because these are the same three tables — roles, assignments
     * and memberships — and two objects over them would be two answers to
     * "who can do what".
     */
    roles: (() => {
      const recordsOver = (repository: SqlInvitationRepository, staff: StaffRecords): RoleRecords => ({
        list: (organizationId) => repository.listRoles(organizationId),
        insert: (role) => repository.insertRole(role),
        update: (organizationId, roleId, changes) =>
          repository.updateRole(organizationId, roleId, changes),
        remove: (organizationId, roleId) => repository.removeRole(organizationId, roleId),
        heldInStores: (organizationId, roleId) => repository.heldInStores(organizationId, roleId),
        seats: () => staff.seats(),
        stores: () => staff.stores(),
      });
      return new RoleService({
        newId: () => randomUUID(),
        records: (id) => recordsOver(new SqlInvitationRepository(executor, dialect), staffRecords.records(id)),
        exclusively: (id, body) =>
          staffRecords.exclusively(id, (staff, tx) =>
            body(recordsOver(new SqlInvitationRepository(executor, dialect, undefined, tx), staff)),
          ),
        isOrganizationOnly,
        /**
         * Read from the registry per request, not snapshotted at boot: a module
         * enabled later declares permissions later, and a role editor composed
         * against a stale list cannot grant what was just installed.
         */
        grantable: () =>
          registry.permissions().flatMap((entry) =>
            entry.item.categories.map((category) => ({
              key: entry.item.key,
              label: entry.item.label,
              description: entry.item.description,
              category,
              moduleId: entry.moduleId,
            })),
          ),
        availableModules: async (organizationId) => {
          const stores = await query
            .table<{ id: string }>('stores', { scope: 'none' })
            .select('id')
            .where('organization_id', organizationId)
            .whereNull('deleted_at')
            .get();
          if (stores.length === 0) return moduleState.availableModules(null);
          const each = await Promise.all(
            stores.map((store) => moduleState.availableModules(store.id as StoreId)),
          );
          return new Set(each.flatMap((modules) => [...modules]));
        },
      });
    })(),
    invitations: (() => {
      const repository = new SqlInvitationRepository(executor, dialect);
      invitationService = new InvitationService(
        {
          newId: () => randomUUID(),
          now: () => new Date(),
          // The WEB app's, for the same reason verification links are: a person
          // follows this in a browser.
          baseUrl: () => process.env.WEB_PUBLIC_URL ?? 'http://localhost:5200',
          brandName: () => branding.platformName,
          mailWait: (email) => mailWait('invitation', email),
          organizationName: (id) => repository.organizationName(id),
          records: (id) => staffRecords.records(id),
          exclusively: (id, body) => staffRecords.exclusively(id, body),
          byLink: (link, body) => staffRecords.byLink(link, body),
          takingBack: (id, body) => staffRecords.takingBack(id, body),
          invitationOf: (link) => staffRecords.invitationOf(link),
          findToken: (hash) => repository.findToken(hash),
          displayName: (userId) => repository.displayName(userId),
          standingOf: (userId) => addressProof.standingOf(userId),
          heldBy: (userId) => addressProof.heldBy(userId),
          audit: async ({ action, userId, metadata }) => {
            await events.emit('auth.audit', {
              action, userId, storeId: null, severity: 'warning', at: new Date().toISOString(), ...metadata,
            });
          },
          emailOf: (userId) => repository.emailOf(userId),
          localeOf: (userId) => repository.localeOf(userId),
          isOrganizationOnly,
        },
        mailer,
      );
      return invitationService;
    })(),
    staffAccess,
    accessReview,
    partnerSearch: new PartnerSearchService({
      stores: async (partnerId) =>
        (await partnerRecords.linksFor(partnerId as never)).map((entry) => ({
          id: entry.link.storeId as string,
          handle: entry.storeHandle ?? '',
          name: entry.storeName ?? '',
        })),
      // A module that is off is not found: its hit would open a screen that refuses.
      apps: async (partnerId) => {
        for (const id of ['apps', 'developer']) {
          if (!(await moduleState.isEnabledPlatformWide(id))) return [];
        }
        return (await appService.appsForPartner(partnerId)).map((entry) => ({
          id: entry.id,
          name: entry.name,
          handle: (entry as { handle?: string }).handle,
        }));
      },
      catalogs: async (partnerId) => {
        if (!(await moduleState.isEnabledPlatformWide('catalogs'))) return [];
        const page = await new CatalogService(
          new SqlCatalogRepository(executor, partnerId, dialect),
        ).list({});
        return page.map((entry) => ({ id: entry.id, name: entry.name, handle: entry.handle }));
      },
      urls: {
        store: (partnerId) => developerPaths.stores(partnerId),
        app: (partnerId, appId) => developerPaths.app(partnerId, appId),
        catalog: (partnerId, catalogId) => developerPaths.catalog(partnerId, catalogId),
      },
    }),
    partnerControllers: [
      /**
       * Campaign requests. One repository for the module, because every
       * statement in it carries the organisation from the argument rather than
       * from construction — see the file.
       */
      adsController({
        campaigns: new AdCampaignService({
          newId: () => randomUUID(),
          now: () => new Date(),
          list: (organizationId) => adCampaigns.list(organizationId),
          find: (organizationId, id) => adCampaigns.find(organizationId, id),
          insert: (campaign) => adCampaigns.insert(campaign),
          update: (campaign) => adCampaigns.update(campaign),
          // The closed set a campaign may name: this partner's own apps.
          appsFor: async (organizationId) =>
            (await appService.appsForPartner(organizationId)).map((entry) => ({
              id: entry.id,
              name: entry.name,
            })),
          emit: async (event, payload) => {
            await events.emit(event, payload as never);
          },
        }),
      }),
      catalogsController({
        catalogServiceFor: (organizationId) =>
          new CatalogService(
            new SqlCatalogRepository(executor, organizationId, dialect),
            // The lines a partner offers. Same organisation scope as the catalog
            // that holds them.
            new SqlCatalogItemRepository(executor, organizationId, dialect),
          ),
        /**
         * Who took it. Organisation-scoped like the catalog itself, so a
         * partner reads their own acceptances and nobody else's.
         */
        adoptionsFor: (organizationId, catalogId) =>
          new SqlCatalogAdoptionRepository(executor, organizationId, dialect).forCatalog(catalogId),
      }),
      /**
       * An app's logs and its webhook endpoints.
       *
       * Every one of these reads has existed since the apps module was built —
       * requests are logged on the way out, and an install registers the app's
       * own endpoints — with nothing serving them at the URLs the reference
       * contracts.
       */
      partnerAppsController({
        apps: appService,
        versions: appVersions,
        installsOf: async (appId) => (await appRecords.storesWithApp(appId)).length,
        namesOf: async (userIds) => new Map(
          (await query.table<{ id: string; first_name: string | null; last_name: string | null }>('users', { scope: 'none' })
            .select('id', 'first_name', 'last_name').whereIn('id', [...userIds]).get())
            .map((row) => [row.id, personName(row)] as const),
        ),
        records: appRecords,
        cleanSvg,
      }),
      appMonitoringController({
        appsForPartner: (partnerId) => appService.appsForPartner(partnerId),
        flushLogs: () => appRequestLogger.flush(),
        logsFor: (appId, since) => appRecords.logsFor(appId, since),
        /**
         * The stores first, then the app's endpoints on them.
         *
         * Both reads are store-scoped tables, and the platform refuses a query
         * with no store predicate — correctly, since without row-level security
         * it would read every tenant's webhooks. The installs answer "which
         * stores may this app's author ask about".
         */
        subscriptionsForApp: async (appId) => {
          const storeIds = await appRecords.storesWithApp(appId);
          const subscriptions = await webhookSubscriptions.subscriptionsForAppAcrossStores(
            appId,
            storeIds,
          );
          return subscriptions.map((entry) => ({
            id: entry.id,
            storeId: entry.storeId,
            eventType: entry.eventType,
            url: entry.url,
            status: entry.status,
            consecutiveFailures: entry.consecutiveFailures,
            disabledReason: entry.disabledReason,
          }));
        },
        deliveriesFor: async (ids, storeIds) =>
          webhookDeliveries.recentForSubscriptions(ids, storeIds),
      }),
      distributionController({ leads: partnerLeads }),
      partnerNoticesController(partnerNotices),
    ],
    mailer,
    verification,
    storeEmailFor,
    mfa,
    registry,
    dialect,
    executor,
    storefront,
    cache,
    events,
    rateLimiter,
    entitlements,
    access,
    moduleState,
    settings,
    dashboard,
    webhooks,
    appNotices,
    withImplied: (held) => registry.withImplied(held),
    drainWebhooks,
    webhookSubscriptions,
    webhookDeliveries,
    identity,
    storeProvisioning: new StoreProvisioningService({
      takenStoreHandles: (handle) => identity.takenStoreHandles(handle),
      access: lastingAccess,
      records: ({ tx }) => new SqlIdentityRepository(executor, dialect, tx),
      /**
       * Every store-scoped permission the platform currently declares.
       *
       * Read off the registry rather than the static SYSTEM_ROLES list, which
       * is built from CORE permissions only — so a freshly created store had a
       * "Store administrator" who could not read the catalogue, because
       * `catalog.read` is declared by the catalog module and reached no role.
       * Partner and platform grants are excluded: neither belongs to a
       * merchant's own store role, and handing them out with a store would be
       * an escalation.
       */
      storePermissions,
      ownerPermissions,
      recordPartnerStore: async (allowed, partnerId, storeId) => {
        await partnerService.recordCreatedStore(allowed, partnerId as never, storeId);
      },
      publish: async (event) => {
        await events.emit(event.type, event.payload);
      },
    }),
    signupPolicy,
    organizationSecurity: new OrganizationSecurityService({
      records: new SqlOrganizationSecurity(query, lastingAccess),
      addressesKnown: config.env !== 'production' || Boolean(process.env.TRUSTED_PROXIES?.trim()),
      now: () => new Date(),
      recordLift: (tx, lift) => tenancyRecords.recordStoreAction(tx, { ...lift, action: 'store.organization_rules_lifted' }),
      audit: (event) => authPorts.audit(event),
    }),
    tenancy: new PlatformTenancyService({
      repository: tenancyRecords,
      modules: () =>
        registry.all().map((entry) => ({ id: entry.manifest.id, label: entry.manifest.label })),
      moduleReleases: (storeId) => moduleState.releasesFor(storeId),
      moduleAvailability: (storeId, moduleId) => moduleState.availability(storeId, moduleId),
      isEntitled: (storeId, moduleId) => entitlements.isModuleEnabled(storeId, moduleId),
      forgetStorefront: async (storeId) => {
        await storefront.forgetStore(storeId);
        // The public file route remembers whether it may answer for ten seconds.
        await cache.invalidateTags([cacheTags.settings(storeId as StoreId)]);
      },
      spaceOutWebhooks: (storeId) => webhooks.spaceOut(storeId as StoreId),
      audit: (event) => authPorts.audit(event),
      now: () => new Date(),
    }),
    partners: partnerService,
    apps: appService,
    appRegistry: appRecords,
    appRequestLogger,
    appVersions,
    storefrontOriginOf,
    automation: new AutomationService(appRecords, lastingAccess),
    billing: billingService,
    functions: functionRegistry,
    appReview: new AppReviewService({
      access: lastingAccess,
      assertWebhookUrl,
      apps: appRecords,
      scopeCatalog,
      publish: async (event) => {
        await events.emit(event.type, event.payload);
      },
      approvedScopesFor: (appId) => appRecords.approvedScopesFor(appId),
      cancelBillingFor: async () => 0,
      currentVersion: async (appId) => currentVersion(await appRecords.versionsFor(appId)),
      ensureAppSubscription: async () => {
        // Review never installs anything; the port exists on the shared shape.
      },
    }),
    appSuspension: new AppSuspensionService({
      access: lastingAccess,
      assertWebhookUrl,
      apps: appRecords,
      scopeCatalog,
      publish: async (event) => {
        await events.emit(event.type, event.payload);
      },
      approvedScopesFor: (appId) => appRecords.approvedScopesFor(appId),
      cancelBillingFor: async () => 0,
      currentVersion: async (appId) => currentVersion(await appRecords.versionsFor(appId)),
      ensureAppSubscription: async () => {
        // Suspending installs nothing; the port exists on the shared shape.
      },
    }),
    scopeCatalog,
    auth,

    resolveSession: async (sessionId) => {
      const session = await sessions.findById(sessionId);
      if (!session) return null;
      // Expired or revoked is not a reduced session; it is no session.
      if (session.revokedAt !== null || session.expiresAt.getTime() <= Date.now()) return null;

      // For the list of devices. Not at every request: that would be a write for each.
      if (Date.now() - session.lastSeenAt.getTime() > SEEN_EVERY_MS) {
        await sessions.touch(session.id, new Date()).catch((error: unknown) => {
          console.error('[auth] When a session was last used could not be written.', error);
        });
      }

      // Suspending somebody revokes their sessions; this is for the one being
      // created at that same moment, which the revocation could not see.
      const person = await identity.findUserById(session.userId);
      if (person?.status !== 'active') return null;

      const [storePermissions, roleKeys] = session.storeId
        ? await Promise.all([
            identity.permissionsFor(session.userId, session.storeId),
            identity.roleKeysFor(session.userId, session.storeId),
          ])
        : [[], []];

      /**
       * Operator permissions are read whether or not a store is selected.
       *
       * They govern every store, so gating them behind having picked one meant
       * an operator who had not chosen a store had no permissions at all — and
       * an operator has no store to choose.
       */
      const platformPermissions = await identity.platformPermissionsFor(session.userId);
      // Only for whoever has no rights of their own here.
      const asPartner = session.storeId && storePermissions.length === 0
        ? await partnerService.partnerAccessTo(session.userId, session.storeId)
        : null;

      return {
        sessionId: session.id,
        userId: session.userId,
        storeId: session.storeId,
        organizationId: session.organizationId,
        permissions: [...new Set([...storePermissions, ...(asPartner?.permissions ?? []), ...platformPermissions])],
        roleKeys,
        // Holding a platform role IS being an operator. Derived rather than
        // stored on the session, so revoking the role takes effect on the next
        // request rather than when the session happens to expire.
        accessType: platformPermissions.length > 0
          ? ('platform' as const)
          : asPartner ? ('partner' as const) : ('member' as const),
        partnerId: asPartner?.partnerId ?? null,
        platformPermissions,
        signedOutOf: session.signedOutOf ?? [],
        secondStep: !person.mfaEnabled ? ('off' as const) : session.secondStep ? ('proved' as const) : ('on' as const),
      };
    },

    sealSession: (sessionId) => sealSessionId(sessionSecret, sessionId),
    sessionSecret,

    storesFor: async (userId) => {
      const memberships = await identity.membershipsFor(userId as never);
      const own = memberships
        .filter((membership) => membership.status === 'active')
        .map((membership) => ({
          id: membership.store.id,
          handle: membership.store.handle,
          name: membership.store.name,
          // So the admin can say a store is suspended instead of rendering one.
          status: membership.store.status,
          // The clock its schedules and dates are in. Whoever works here needs
          // it, with or without the right to change the store's settings.
          timeZone: membership.store.timeZone,
        }));
      // A client's store comes after their own ones, and once.
      const seated = new Set(own.map(({ id }) => id));
      const clients = await partnerService.clientStoresOf(userId as never);
      return [...own, ...clients
        .filter(({ id }) => !seated.has(id))
        .map(({ id, handle, name, status, timeZone }) => ({
          id, handle, name, status: status as (typeof own)[number]['status'], timeZone,
        }))];
    },

    opensStoresFrom: async (context) => {
      const memberships = await identity.membershipsFor(context.userId as never);
      for (const { status, store, organizationId } of memberships) {
        if (status !== 'active') continue;
        // The same question `POST /stores` asks, as if this store were open.
        const { allowed } = await access.evaluate({
          context: {
            ...context,
            storeId: store.id,
            organizationId,
            permissions: await heldBy(String(context.userId), store.id),
          },
          permission: 'stores.create',
          moduleId: 'auth',
        });
        if (allowed) return { handle: store.handle, organizationId };
      }
      return null;
    },

    products,
    // The store is passed explicitly rather than read from context here, so a
    // worker outside a request can build one too.
    productServiceFor: makeProductService,
    collectionServiceFor: makeCollectionService,
    customerServiceFor: (storeId) =>
      new CustomerService(customerRecords, customerToolkit, storeId as never),
    requestServiceFor: (storeId) =>
      new RequestService(
        requests,
        {
          ...requestToolkit,
          // Resolved through store → platform → environment → declared default,
          // so a module never has to know which level answered.
          setting: async (key, fallback) =>
            ((await settings.get(key, storeId as never)).value as never) ?? fallback,
        },
        storeId as never,
      ),
    inventory,
    pages: pageService,
    metaobjects: metaobjectService,
    purchaseOrders: new PurchaseOrderService(purchaseOrders, locations, inventory, purchaseOrderToolkit),
    transfers: new TransferService(transfers, locations, inventory, transferToolkit),
    // Built here because a controller needs its module's services, and this is
    // the only place that has them. The transport receives the finished list.
    controllers: [
      /**
       * Discount codes. The resource is passed in because the shared aggregate
       * repository reads its declared fields to build every statement — the
       * same declaration the list engine and the API reference use.
       */
      discountsController({ discounts: discountService }),
      /**
       * Gift cards. Same reason the resource travels with the repository: the
       * shared aggregate repository builds its statements from the declared
       * fields rather than from a second copy of the schema.
       */
      giftCardsController({ giftCards: giftCardService }),
      /**
       * The same factories the platform services object uses — not copies of
       * them. Copies are what B42-002 was: the SEO repository reached one
       * construction site and not the other, and every visible signal said the
       * save had worked.
       */
      catalogController({
        /**
         * A product's recorded history (**B51-001**).
         *
         * The actor port resolves a stored user id to a name, because
         * `actor_label` holds an id for anything a person did and
         * "seed-user created this product" is a merchant reading our primary
         * key. Platform-scoped read, like the page editor's author lookup, and
         * null when the person is gone rather than inventing a name.
         */
        productHistoryFor: (storeId, productId) =>
          withRequestContext(storefrontContext(storeId), () =>
            new ProductHistoryRepository(executor, dialect, async (actorId) => {
              const row = await query
                .table<{ first_name: string | null; last_name: string | null; email: string }>(
                  'users',
                  { scope: 'none' },
                )
                .select('first_name', 'last_name', 'email')
                .where('id', actorId)
                .whereNull('deleted_at')
                .first();
              if (!row) return null;
              const full = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
              return full === '' ? String(row.email) : full;
            }).forProduct(productId),
          ),
        productServiceFor: makeProductService,
        collectionServiceFor: makeCollectionService,
        /**
         * Importing a catalogue (**B17-009 / B43-005**).
         *
         * Three things it needs and a product service does not: the store's
         * own currency, so an import cannot leave a price the shop cannot sell
         * at; the SAME create path a typed product goes through, so imported
         * products are not a second kind of product; and a way to write the
         * 301s that keep the old store's links alive, which is the half of a
         * migration that is not a data copy.
         */
        productImportFor: (storeId) =>
          new ProductImportService(
            makeProductService(storeId),
            () => currencyOf(storeId),
            /**
             * The redirect service the merchant's own redirect screen uses —
             * not a direct write. Its refusals are the ones that matter here:
             * a source already redirecting is refused rather than replaced, so
             * re-running an import cannot silently repoint a rule the merchant
             * fixed by hand.
             */
            new RedirectService(urlRedirects, async (type, payload) => {
              await events.emit(type, payload);
            }),
            /**
             * Collection membership through the collection SERVICE (**B44-001**).
             *
             * Not a direct write to `product_ids`: an automated collection
             * refuses manual members, because its membership comes from its
             * conditions and two sources of truth is a collection that
             * disagrees with itself. The import learns that from the aggregate
             * rather than re-deciding it.
             */
            {
              findByName: async (name) => {
                const collection = await makeCollectionService(storeId).byName(name);
                return collection
                  ? {
                      id: collection.id,
                      version: collection.version,
                      productIds: collection.productIds,
                      automated: collection.type === 'automated',
                    }
                  : null;
              },
              addProducts: (input) => makeCollectionService(storeId).setProducts(input),
            },
            /**
             * The product's photograph (**B47-002**).
             *
             * Built from the same `FileService` the media library uses, so an
             * imported image is an ordinary file in the merchant's library
             * rather than a second kind of storage — and the URL the row
             * carries is this platform's, so the storefront stops depending on
             * the store being left.
             */
            new ProductImageWriter(executor, dialect, {
              upload: (command) => makeFileService(storeId).upload(command),
            }),
            /**
             * The store's own custom fields (**B44-001**).
             *
             * Definitions and the write in one port, because the definition is
             * what gives a metafield meaning — an import that could write
             * without reading them would be inventing schema from a header.
             */
            new ProductMetafieldWriter(executor, dialect),
          ),
      }),
      customersController({
        customerServiceFor: (storeId) =>
          new CustomerService(customerRecords, customerToolkit, storeId as never),
        // The customer REPOSITORY, not the service: a segment answers through
        // the same listing path the customer screen uses, so the two can never
        // disagree about the same filter.
        segmentServiceFor: () =>
          new SegmentService(segmentRecords, customerRecords, customerToolkit),
        companyServiceFor: () => new CompanyService(companyRecords, companyToolkit),
      }),
      /**
       * Where a merchant configures how their store takes money and ships.
       *
       * Built per store like every other service here: a rate or a method
       * belongs to one store, and a repository constructed outside that scope
       * would edit whichever store happened to build it.
       */
      deliveryController({
        rateServiceFor: (storeId) => new SqlOfflineRateRepository(executor, storeId, dialect),
      }),
      /**
       * The media library.
       *
       * The provider is chosen once, from configuration, and handed in — so
       * nothing below this line knows whether the bytes land on a disk or in a
       * bucket, which is the whole of §4.6 for storage.
       */
      filesController({
        fileServiceFor: makeFileService,
        folderServiceFor: (storeId) => new FolderService(makeFileService(storeId), new SqlFolderRepository(executor, storeId, dialect)),
        listViews,
        resizesImages: fileDelivery.resizes,
        limits: uploadLimits,
        spool: uploadSpool,
        storeIsPrivate: async (storeId) =>
          (await moduleState.isEnabledForStore(storeId as StoreId, 'storefront')) &&
          (await accessFor(storeId).get()).state === 'private',
      }),
      paymentsController({
        offlineMethodServiceFor: (storeId) =>
          new SqlOfflineMethodRepository(executor, storeId, dialect),
      }),
      ordersController({
        orderLinesFor: (storeId, orderId) =>
          withRequestContext(storefrontContext(storeId), () =>
            new SqlOrderRepository(executor, dialect).linesOf(orderId),
          ),
        requestServiceFor: (storeId) =>
          new RequestService(
            requests,
            {
              ...requestToolkit,
              setting: async (key, fallback) =>
                ((await settings.get(key, storeId as never)).value as never) ?? fallback,
              // Third-party validation, after the module's own rules — see the
              // note in `sendQuote`.
              runFunctionPoint: (point, input) =>
                functionRegistry.runPoint(point, storeId as never, input),
            },
            storeId as never,
          ),
      }),
      inventoryController({
        inventory,
        purchaseOrders: new PurchaseOrderService(
          purchaseOrders,
          locations,
          inventory,
          purchaseOrderToolkit,
        ),
        transfers: new TransferService(transfers, locations, inventory, transferToolkit),
      }),
      contentController({
        pages: pageService,
        // The toolkit has recorded every page edit since the module was built
        // and nothing read it back.
        pageHistory: (pageId) => new SqlPageHistoryRepository(executor, dialect).forPage(pageId),
        /**
         * Where a page can be looked at on the live storefront.
         *
         * Built here because this is the only place that knows the host a
         * storefront answers on — the same value the theme editor's preview
         * frame uses, so the two cannot point at different origins.
         */
        storefrontUrlFor,
        previewLinkFor: async (storeId, { kind, id, path }) => {
          const row = await storeRow<{ handle: string }>(storeId, 'handle');
          if (!row) return null;
          const { token, expiresAt } = signContentPreview(sessionSecret, { storeId, kind, id });
          const origin = storefrontOriginFor({
            handle: String(row.handle),
            storefrontHost: storefrontHostSuffix,
            scheme: storefrontScheme,
            port: storefrontPort,
          });
          return {
            url: `${origin}${path}?${CONTENT_PREVIEW_PARAM}=${token}`,
            expiresAt: expiresAt.toISOString(),
          };
        },
        metaobjects: metaobjectService,
        entryImports,
        entryPages: entryPageService,
        customFields: customFieldService,
        recordFields,
        shopFields,
        fileLabel,
        recordLabels,
        // An entry is named by its id in a field, exactly as a file is.
        entryUsage: async (entryId) => {
          // Until every record is in the index, what it lacks is searched for.
          if (await fieldIndex.isWhole()) return fieldLists.usesOf({ kind: 'entry', id: entryId });
          const storeId = requireStoreContext('content.entry.usage').storeId as string;
          const found = await Promise.all(entryUsers.map((source) => source.find(storeId, [entryId])));
          return found.flat().map(({ kind, id, parentId, title }) => ({ kind, id, parentId, title }));
        },
        /**
         * The legal pages. The table, the resource and the storefront's reader
         * have existed since this module was written and nothing ever wrote a
         * row — so every theme's footer link was missing.
         */
        policies: new PolicyService(
          new SqlPolicyRepository(executor, dialect),
          createToolkitPorts({ executor, events, dialect, ownerEntity: 'Policy', ownerTable: 'policies' }),
          /**
           * A policy's other languages (**B56-004**).
           *
           * `policies_translations` has been provisioned since `Policy`
           * declared its translatable fields and had never been written to —
           * on the one entity a shopper is told they are agreeing to.
           */
          new SqlTranslationRepository(executor, 'policies_translations', dialect),
          localesHere,
          new SqlPageRevisionRepository(executor, dialect),
          staffName,
        ),
        menus: menuService,
        /**
         * Blogs, with a rename and a translation panel (**B55-005**).
         *
         * The same store the post service reads for a post's blog, given its
         * own service now that a blog has more than one thing done to it.
         */
        blogs: new BlogService(
          blogRecords,
          new SqlTranslationRepository(executor, 'blogs_translations', dialect),
          localesHere,
          /**
           * The STRICT writer, not the swallowing one (**B62-004**).
           *
           * A blog rename fans out into one rule per live post underneath it,
           * and the service reports how many landed. It cannot count what it
           * cannot hear refused.
           */
          recordRedirectStrict,
          /**
           * Every live post address under a blog, in one language — the
           * fan-out's input. Content's own tables, read through content's own
           * repository, so no module reaches into another's (§14.1).
           */
          (blogId, locale) => blogPostAddresses.addressesIn(blogId, locale),
          {
            earlier: earlierHandles,
            seo: new SqlSeoRepository(executor, 'blogs_seo', dialect),
            toolkit: blogToolkit,
            remove: (id) => blogRecords.softDelete(id),
            posts: blogPostService,
            fields: recordFields.blog,
            index: fieldIndex,
          },
        ),
        blogPosts: blogPostService,
        fieldLists,
        listViews,
        timeZoneFor: storeTimeZone,
      }),
      commentController({
        comments: commentService,
        context: new SqlCommentContext(executor, dialect),
        storefrontUrlFor,
        listViews,
      }),
      // The merchant's half of the partner gate: store-scoped, so it mounts with
      // the modules. The partner's own half is not store-scoped and does not.
      appsController({ apps: appService }),
      /**
       * The merchant's side of a partner catalog.
       *
       * Store-scoped, because the merchant adopts into their own store — a
       * partner seat cannot write here, and building that to make an import
       * work would be a far larger change to auth than an import deserves.
       */
      // The store's own currency, so an import cannot leave behind a price the
      // shop cannot sell at. USD when a store has never been given one — the
      // same default the zero-price path already used.
      catalogAdoptionController({
        adoption: () =>
          new CatalogAdoptionService({
            linkedPartners: async (storeId) =>
              (await partnerService.partnersForStore(storeId as never))
                // The merchant's own grant is what makes a catalog visible, so
                // a request they have not accepted yet offers nothing.
                .filter((entry) => entry.link.status === 'active')
                .map((entry) => ({ partnerId: entry.partnerId, partnerName: entry.partnerName })),
            publishedCatalogs: async (partnerId) =>
              new CatalogService(
                new SqlCatalogRepository(executor, partnerId, dialect),
              ).list({ status: 'published' }),
            itemsFor: async (partnerId, catalogId) =>
              new SqlCatalogItemRepository(executor, partnerId, dialect).forCatalog(catalogId),
            /**
             * The store's own currency, so an import cannot leave a price the
             * shop cannot sell at. USD when a store has never been given one —
             * the same default `createProduct` already fell back to.
             */
            storeCurrency: currencyOf,
            createProduct: async (input) => {
              const created = await makeProductService(input.storeId as string).create({
                title: input.title,
                description: input.description ?? '',
                // Drafts on purpose — see `adopt` for why an import must not
                // put unseen items on a live storefront.
                status: 'draft',
                /**
                 * Converted through the platform's own decimal parser, not by
                 * multiplying by 100 here — `moneyFromDecimalString` knows that
                 * JPY has no minor unit and that "24.50" is 2450 and not 24.5.
                 *
                 * A line quoted on request arrives as zero in the store's base
                 * currency, as a draft, for the merchant to price.
                 */
                price:
                  input.priceAmount && input.priceCurrency
                    ? moneyFromDecimalString(input.priceAmount, input.priceCurrency)
                    : moneyFromDecimalString('0', await currencyOf(input.storeId)),
              });
              return { id: created.id, handle: created.handle };
            },
            /**
             * The partner's copy of the news.
             *
             * Scoped to the PARTNER's organisation, not the merchant's store:
             * it is the partner's record of their own offer being accepted, and
             * the only reader is their catalog screen.
             */
            recordAdoption: (input) =>
              new SqlCatalogAdoptionRepository(executor, input.partnerId, dialect).record({
                catalogId: input.catalogId,
                storeId: input.storeId,
                storeName: input.storeName,
                createdCount: input.createdCount,
                skippedCount: input.skippedCount,
                repricedCount: input.repricedCount,
              }),
            storeName: async (storeId) => {
              const profile = await new SqlStoreProfileRepository(query)
                .get(storeId as never)
                .catch(() => null);
              return profile?.name ?? null;
            },
          }),
      }),
      messagesController(
        contactMessages as never,
        new SqlSubscribers(
          query,
          storeToolkit,
        ),
      ),
      /**
       * Where old links lead. The route, the permission and the event have been
       * declared since the storefront was built; nothing served them, so the
       * rules a handle change wrote could not be seen, let alone undone.
       */
      redirectsController({
        listViews,
        redirects: () =>
          new RedirectService(
            urlRedirects,
            async (type, payload) => {
              await events.emit(type, payload);
            },
            /**
             * The same reader the storefront itself uses (**B41-003**).
             *
             * Not a second implementation of "is this published": the stale
             * report has to agree with what a visitor would actually get, and
             * two answers to that question is how a report starts telling a
             * merchant their link is fine when it is not. Scoped by the request
             * context like every other query here.
             */
            redirectTargets(),
          ),
      }),
      preferencesController({ preferencesFor }),
      privacyController({ privacyFor, pixelsFor }),
      notificationsController({ notificationsFor, storeEmailFor }),
      accessController({ accessFor }),
      editorController(editorServices as never),
      themeLibraryController({
        // Only of a version a theme still has: a fixed one has nothing to report.
        renderProblems: async (storeId) => {
          const themes = await new SqlThemeRepository(executor, dialect, () => randomUUID()).all();
          return isolation.problemsOf(storeId).flatMap(({ versionRef, template, where, reason, at }) => {
            const theme = themes.find((entry) => entry.versionRef === versionRef);
            return theme
              ? [{ themeId: theme.id, template, where, reason, at: new Date(at).toISOString() }]
              : [];
          });
        },
        library: () => themeWorkbench.library(),
        save: (_storeId, themeId) => themeWorkbench.save(themeId),
        suffixes: (_storeId, type) => themeWorkbench.suffixes(type),
        entrySuffixes: (_storeId, kind, of) => themeWorkbench.entrySuffixes(kind, of),
        previewLink: async (storeId, themeId) => {
          // Refuses a theme this store does not have, rather than sign a link to nothing.
          await editorServices.sessionFor(storeId, themeId);
          return (await previewFor(storeId, themeId, 'templates/index.json', undefined, false)).url ?? '';
        },
        createTemplate: async (storeId, themeId, input) => {
          const { session } = await editorServices.sessionFor(storeId, themeId);
          return editorService.createTemplate(session, input);
        },
      }),
      domainsController({ domains: domainServiceFor } as never),
      billingController({ billing: billingService }),
      /**
       * The store's own identity — the General settings screen's fields.
       *
       * Owned by auth because auth owns the `stores` table; the settings screen
       * reads and writes it through here rather than through the layered
       * settings endpoint, which refused every one of these keys.
       */
      storeProfileController(
        storeProfiles,
        new SqlStaffRepository(query),
        recordStoreChange('Store details updated'),
      ),
      storeBrandController(
        {
          get: (storeId) => brands.get(storeId),
          change: (storeId, apply, saved) => brands.change(storeId, apply, saved),
          picture: async (fileId) => {
            const file = await fileLabel(fileId);
            return file?.mimeType.startsWith('image/') ? { id: file.id, url: file.url, alt: file.alt } : null;
          },
          record: recordStoreChange('Brand updated'),
        },
      ),
      businessEntityController(new SqlOrganizationRepository(query)),
      activityController({
        log: new ActivityLog(query),
        sources: activitySourcesFrom(registry),
        availableModules: (storeId) => moduleState.availableModules(storeId),
      }),
      partnerController({
        partners: partnerService,
        pixelsByPartner: (storeId) => new SqlPixels(executor, dialect, storeId).byPartner(),
        grantablePermissions: async () => {
          const available = await moduleState.availableModules(
            requireStoreContext('partners.permissions').storeId,
          );
          return registry
            .permissions()
            .filter((entry) => isStoreGrantable(entry.item) && available.has(entry.moduleId))
            .map(({ item }) => ({ key: item.key, label: item.label, description: item.description ?? '' }));
        },
      }),
      // Core's own routes go through the same door as a module's, so they are
      // authorised the same way and — the reason this matters — appear in the
      // generated API reference. A hand-registered endpoint does not.
      webhooksController({
        registry,
        moduleState,
        deliveries: webhookDeliveries,
        subscriptions: webhookSubscriptions,
        access: lastingAccess,
        allowLoopback: webhookLoopback,
        webhooks,
        drainWebhooks,
      }),
    ],
    routes,
    rendering: renderPool,
    checkTheme: (job) =>
      withRequestContext(storefrontContext(job.storeId), async () => {
        const watch = options.renderWatch;
        const themes = new SqlThemeRepository(executor, dialect, () => randomUUID());
        if (job.kind === 'publish-check') {
          const source = themeSourceFor(job.theme);
          return new PublishService(themes, themeVersions, drafts, async () => {}).preflight(
            { themeId: job.theme.id, source },
            job.files,
            watch,
            job.whole,
          );
        }
        try {
          return {
            theme: packTheme(
              new ThemeInstallService(themeVersions, themes, compatMap, newThemeId).read(
                Buffer.from(job.archive.buffer, job.archive.byteOffset, job.archive.byteLength),
                watch?.entering,
              ),
            ),
          };
        } catch (error) {
          if (!(error instanceof ThemeInstallError)) throw error;
          return { refused: { code: error.code, message: error.message, problems: error.problems } };
        }
      }),
    forgetForRendering: async (storeId) => {
      await moduleState.forget(storeId as StoreId);
      await storefront.forgetStore(storeId);
    },
    finishWork: async () => {
      await Promise.all([jobs.stop(), mailQueue?.stop()]);
    },
    shutdown: async () => {
      await renderPool.stop();
      await pool.end();
    },
  };
}

/** Correlation id for a request that arrives without one. */
export function newRequestId(): string {
  return randomUUID();
}

const PLACEHOLDER_WORDS =
  /change|replace|this|with|your|session|secret|password|passphrase|random|string|example|production|development|staging|test|key|here|please|admin/g;

/** What a hand follows along the alphabet or a keyboard, in either direction. */
const SEQUENCES = [
  'abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p',
].flatMap((row) => [row, [...row].reverse().join('')]);

/** Without every piece of four or more that follows a sequence or was there before. */
function unforeseen(text: string): string {
  let left = '';
  for (let at = 0; at < text.length; ) {
    let length = 0;
    for (let next = 4; at + next <= text.length; next += 1) {
      const piece = text.slice(at, at + next);
      if (!SEQUENCES.some((row) => row.includes(piece)) && !text.slice(0, at).includes(piece)) break;
      length = next;
    }
    if (length === 0) left += text[at];
    at += length || 1;
  }
  return left;
}

/**
 * Whether somebody could arrive at this secret by trying.
 *
 * Lenient on purpose. No earlier release said how long it had to be, and a
 * server that runs must go on running after an upgrade: 16 characters is the
 * shortest that common generators give (`openssl rand -hex 8`). What it refuses
 * is short, or leaves too little once repetition, sequences, placeholder words
 * and our own name are taken away.
 */
export function isGuessable(secret: string): boolean {
  // Found again inside itself written twice: the length of the piece it repeats.
  const piece = secret.slice(0, `${secret}${secret}`.indexOf(secret, 1));
  if (piece.length < 16 || new Set(piece).size < 5) return true;
  const plain = piece.toLowerCase().replace(PLACEHOLDER_WORDS, '').replaceAll(branding.slug, '').replace(/[^a-z0-9]/g, '');
  return unforeseen(plain).length < 8;
}

/**
 * The session secret, or a refusal to boot without one.
 *
 * Production gets no default. A hardcoded fallback there would mean every
 * deployment that forgot the variable shared one publicly-known signing key,
 * and anyone reading this file could mint a session cookie for any account —
 * a platform that boots and is silently unauthenticated is worse than one that
 * does not boot.
 *
 * Development gets a fixed, obviously-named default so a checkout runs without
 * ceremony. Fixed rather than random because it has to survive a restart:
 * a random one signs everybody out on every reload, which is exactly the kind
 * of "flaky login" nobody stops to diagnose.
 */
export function resolveSessionSecret(env: string): string {
  const development = 'development-secret-not-for-production';
  const configured = process.env.SESSION_SECRET?.trim();

  // The development default is in this file, so setting it is not setting one.
  if (env === 'production' && (!configured || configured === development)) {
    throw new Error(
      'SESSION_SECRET is not set. It signs sessions, previews and file links, so production does not ' +
        'start without it. Set it to the output of `openssl rand -hex 32`. On your own machine, ' +
        'start with `pnpm --filter @deservefirst/api run dev` instead, or set NODE_ENV=development: ' +
        'unset means production.',
    );
  }
  if (env === 'production' && configured && isGuessable(configured)) {
    throw new Error(
      'SESSION_SECRET is too easy to guess, and whoever guesses it can sign in as anybody. ' +
        'Set it to the output of `openssl rand -hex 32`.',
    );
  }

  return configured || development;
}
