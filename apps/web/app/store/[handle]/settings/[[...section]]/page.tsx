/**
 * Web · app/store/[handle]/settings/[[...section]]/page.tsx
 * The settings overlay, deep-linkable per section (§8.5). An optional catch-all
 * so `/settings` and `/settings/general` both resolve, and every one of the 19
 * sections has its own shareable URL.
 * Layer: web.
 */

import { storeAddress } from '@deservefirst/config';
import { notFound, redirect } from 'next/navigation';

import {
  availableModuleIds,
  SETTINGS_NAV,
  closedSettings,
  organizationPaths,
  settingsEntry,
  settingsPaths,
  settingsSectionAt,
  storePaths,
  type CustomFieldDefinition,
} from '@deservefirst/contracts';

import { adminScreen } from '../../../../../lib/admin-screen';
import { signInUrl } from '../../../../../lib/auth-entry';

import { ApiError, apiFetch } from '../../../../../lib/api';
import { customDataView } from '../../../../../lib/custom-data-paths';
import { keepOpen } from '../../../../../lib/keep-open';
import { COUNTRIES } from '../../../../../lib/countries';
import { countryChoices, localChoices } from '../../../../../lib/local-choices';
import { availableSettings, hiddenSettingsSections, isSettingsSection } from '../../../../../lib/settings-sections';
import { partReader } from '../../../../../lib/part-read';
import { BUSINESS_DETAILS, isGeneralPage, type SettingsPage } from '../../../../../lib/settings-pages';
import { readGeneralPage } from '../../../../../lib/settings-pages-read';
import type { OrganizationProfileDto } from '../../../../../components/OrganizationDetails';
import { readModuleAccess } from '../../../../../lib/module-access';
import { SessionUnreadable } from '../../../../../components/SessionUnreadable';
import { readSession } from '../../../../../lib/stores';
import { isOtherStore } from '../../../../../lib/store-taken';
import { isNoAnswer } from '../../../../../lib/unreachable';
import { KeepScreen } from '../../../../../components/KeepScreen';
import { isNotificationPage } from '../../../../../lib/notification-pages';
import { StoreSettings } from '../../../../../components/StoreSettings';
import type {
  PaymentMethodDto,
  ShippingRateDto,
} from '../../../../../components/CommerceSettings';
import type { StoreProfileDto } from '../../../../../lib/types';
import type { CustomData } from '../../../../../components/CustomDataSettings';
import type { ErasedFieldDto } from '../../../../../components/custom-fields/ErasedFields';
import type { HiddenFieldDto } from '../../../../../components/custom-fields/HiddenFields';
import type { ContentTypeChoice } from '../../../../../components/custom-fields/FieldDefinitionForm';
import type { DomainDto } from '../../../../../components/DomainSettings';
import type { PolicyDto } from '../../../../../components/PolicySettings';
import { visitorPageAt, type PixelDto, type PrivacyDto, type VisitorSettings } from '../../../../../lib/visitor-settings';
import { policySlug } from '../../../../../lib/policy-slug';
import type { LocationSettingsDto } from '../../../../../components/LocationSettings';
import type { StaffMemberDto } from '../../../../../components/StaffSettings';
import { readSecurityView, type SecurityView } from '../../../../../lib/organization-security';
import { roleAt, usersPath, type RolesOverview } from '../../../../../lib/roles';
import { peopleOf, type StaffOverviewDto } from '../../../../../lib/staff-access';
import type {
  ResolvedSettingDto,
  SettingDto,
  WebhookDeliveryDto,
  AppChargeDto,
  InstalledAppDto,
  NotificationsDto,
  PartnerAccessDto,
  PermissionDto,
  WebhookEventDto,
  WebhookSubscriptionDto,
} from '../../../../../lib/types';

/** The rights that decide what can be changed on these sections. */
const CHANGING = [
  'store.settings.manage', 'store.webhooks.manage', 'store.partners.manage', 'store.apps.manage',
  'store.billing.approve', 'content.manage', 'content.publish', 'inventory.manage', 'store.themes.manage',
] as const;

const USERS = 'organization-account';
/** The addresses the organization lets in. Its records are read with it. */
const NETWORK = 'network-policies';
/** The one page inside General. */
const CONTACT = 'store-contact-details';
/** The sections with pages of their own inside; the others are one screen each. */
const WITH_PAGES = new Set([USERS, 'general', 'domains', 'legal', 'privacy', 'customer_events', 'notifications', NETWORK, 'organization-details']);
const screenKey = (section: readonly string[] = []): string =>
  WITH_PAGES.has(section[0] ?? '') ? section.join('/') : (section[0] ?? 'general');
/** Whose record the second part of the address names: a person, a domain or a policy. */
const WITH_RECORDS = new Set([USERS, 'domains', 'policies']);

/** Whether a section has a screen at the rest of the address. */
const goesOn = (id: string, [first, ...rest]: readonly string[]): boolean =>
  first === undefined ||
  // It answers for the rest itself.
  id === 'custom_data' ||
  visitorPageAt(id, [first, ...rest]) !== null ||
  (id === 'general' && (first === CONTACT || isGeneralPage(first)) && rest.length === 0) ||
  (id === 'organization-details' && first === BUSINESS_DETAILS && rest.length === 1) ||
  (id === USERS && first === 'roles') ||
  (id === 'notifications' && isNotificationPage(first) && rest.length === 0) ||
  (id === USERS && first === 'security' && (rest.length === 0 || (rest.length === 1 && rest[0] === 'activity'))) ||
  (id === NETWORK && rest.length === 0) ||
  (WITH_RECORDS.has(id) && rest.length === 0);

export default adminScreen('/store/:handle/settings/*section', keepOpen(async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; section?: string[] }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle, section } = await params;
  const asked = section?.[0] === undefined ? undefined : settingsSectionAt(section[0]);
  if (asked !== undefined) {
    const known = asked === 'organization-details' || isSettingsSection(asked, []);
    if (!known || !goesOn(asked, section!.slice(1))) notFound();
  }

  const read = await readSession();
  // Keyed, so that one screen never stands in for another.
  const key = screenKey(section);
  const unread = (error: unknown) => <KeepScreen key={key} instead={<SessionUnreadable error={error} />} />;
  if (read.kind === 'failed') return unread(read.error);
  if (read.kind === 'signedOut') redirect(signInUrl());
  const { session } = read;

  const store = session.stores.find((entry) => entry.handle === handle);
  // A handle this operator has no membership for is a 404 to them, not a
  // silent fallback to whichever store happens to be first.
  if (!store) redirect('/');
  // Without a section it is the first this person has: what stands beside the list.
  const first = asked !== undefined || session.permissions.includes('store.settings.read')
    ? undefined
    : settingsEntry(handle, session.permissions, availableModuleIds((await readModuleAccess().catch(() => null)) ?? []));
  const active = asked ?? (first ? settingsSectionAt(first.split('/').at(-1)!) : 'general');

  /** Set when something this screen is drawn from got no answer. */
  let unanswered: unknown = null;
  const orNone = <T,>(none: T) => (error: unknown): T => {
    // Of a store that is no longer the open one nothing was said either.
    if (isNoAnswer(error) || isOtherStore(error)) unanswered ??= error;
    return none;
  };
  /** The same for what a section is made of: drawn empty, it would say there is none. */
  let listUnanswered: unknown = null;
  const orNoList = <T,>(none: T) => (error: unknown): T => {
    if (isNoAnswer(error)) listUnanswered ??= error;
    return none;
  };

  /**
   * The store record's own fields.
   *
   * Read for every section rather than only for General, because the rail shows
   * the organisation and the store name at the top of the overlay whichever
   * section is open — and those were HARDCODED before this.
   */
  let profile: StoreProfileDto | null = null;
  try {
    profile = (await apiFetch<StoreProfileDto>('/auth/store-profile')).data;
  } catch (error) {
    // These two sections are the profile: without it they would be left out.
    const none = ['general', 'languages'].includes(active) ? orNoList : orNone;
    profile = none<typeof profile>(null)(error);
  }

  const access = await readModuleAccess().catch(orNone(null));
  const available = availableModuleIds(access ?? []);
  const closed = closedSettings(session.permissions);
  /** The pages about security, which ask for less than the lists around them. */
  const securityPart = active === NETWORK ? NETWORK : active === USERS && section?.[1] === 'security' ? 'security' : null;
  const opened = securityPart === 'security' ? `${USERS}/security` : active;
  // An address of a section this person cannot use leads to one they can. The
  // session has said so, whatever else got no answer (F19).
  if (closed.includes(opened)) {
    redirect(settingsEntry(handle, session.permissions, available) ?? storePaths.root(handle));
  }
  let contributed: SettingDto[] = [];
  let effective: ResolvedSettingDto[] = [];
  try {
    // Two reads with different jobs: the registry says what a setting IS —
    // label, kind, options — and the resolver says what its value is here and
    // which level supplied it. Neither can answer the other's question.
    const [declared, resolved] = await Promise.all([
      apiFetch<SettingDto[]>('/platform/settings'),
      apiFetch<ResolvedSettingDto[]>('/platform/effective-settings'),
    ]);
    contributed = availableSettings(declared.data, available);
    effective = resolved.data;
  } catch (error) {
    // The settings screen must still open when the API is down; an empty form
    // is better than a stack trace where the settings should be.
    contributed = orNone<SettingDto[]>([])(error);
    effective = [];
  }

  // Asked rather than inferred: a seat that may not see the organization is
  // refused here, and then its row is not offered either.
  const organization = await apiFetch<OrganizationProfileDto>('/auth/organization').then(
    ({ data }) => data,
    orNone(null),
  );
  const organizationId = organization?.id ?? null;
  /** One company, which has a page here: the organization's own screen has none. */
  const businessId = active === 'organization-details' ? (section?.[2] ?? null) : null;
  // It has a screen of its own, beside every store rather than inside one.
  if (active === 'organization-details' && organizationId && !businessId) {
    redirect(organizationPaths.details(organizationId));
  }
  const hiddenSections = [...closed, ...hiddenSettingsSections(contributed, available, organizationId)];
  if (!(organization && businessId) && !isSettingsSection(opened, hiddenSections)) {
    // "It is not there" was not said, so nobody is sent away from it. A module
    // that is switched off was said, by the list of modules.
    const modules = SETTINGS_NAV.find((row) => row.id === active)?.modules;
    const off = modules?.every((id) => access?.some((entry) => entry.id === id && !entry.available)) ?? false;
    if (unanswered && !off && isSettingsSection(active, closed)) return unread(unanswered);
    // Named in the list for the day it exists: until then there is no such address.
    if (!modules && active !== 'organization-details') notFound();
    redirect(settingsPaths.general(handle));
  }
  if (profile) profile = { ...profile, choices: localChoices(profile, session.locale ?? 'en') };

  let settingsPage: SettingsPage | null = null;
  const inGeneral = active === 'general' ? section?.[1] : undefined;
  if (isGeneralPage(inGeneral)) {
    settingsPage = await readGeneralPage(inGeneral, {
      storeId: store.id, permissions: session.permissions, query: (await searchParams) ?? {},
    }).catch(orNoList(null));
    // Refused, or a feature that is off: General is without its row too.
    if (!settingsPage && !listUnanswered) redirect(settingsPaths.general(handle));
  }
  const countryNames = (value: string) =>
    countryChoices([{ value, label: value }], session.locale ?? 'en')[0]?.label ?? value;
  if (organization && businessId) {
    const entity = organization.entities.find(({ id }) => id === businessId);
    // Gone, or never there: the list is where to look.
    if (!entity) redirect(organizationPaths.details(organization.id));
    settingsPage = {
      kind: 'business',
      organizationId: organization.id,
      entity: { ...entity, countryName: countryNames(entity.countryCode) },
      stores: organization.stores.filter(({ businessEntityId }) => businessEntityId === entity.id),
      countries: profile?.choices.countries ?? countryChoices(COUNTRIES, session.locale ?? 'en'),
      mayChange: session.permissions.includes('organization.entities.manage'),
    };
  }
  /** The company this store trades as, for the first card of General. */
  const tradesAs = organization?.stores?.find(({ id }) => id === store.id)?.businessEntityId;
  const business = organization?.entities?.find(({ id }) => id === tradesAs);

  // Fetched only for the section that shows them. Every section paying for the
  // delivery log is three wasted round trips on the eighteen that never use it.
  let subscriptions: WebhookSubscriptionDto[] = [];
  let deliveries: WebhookDeliveryDto[] = [];
  let eventTypes: WebhookEventDto[] = [];
  const noticePage = active === 'notifications' && isNotificationPage(section?.[1]) ? section[1] : null;
  const readsSettings = session.permissions.includes('store.settings.read');
  // Two rights open this section, and each has its own pages in it.
  if (noticePage && !(noticePage === 'webhooks' ? session.permissions.includes('store.webhooks.manage') : readsSettings)) {
    redirect(settingsPaths.notifications(handle));
  }
  // The site sends these emails. Without that module there are none, and no page about them.
  const overview = active === 'notifications' && readsSettings && noticePage !== 'webhooks' && available.has('storefront')
    ? await apiFetch<NotificationsDto>('/storefront/notifications').then(({ data }) => data, orNoList(null))
    : null;
  if (noticePage === 'staff' && !overview && !listUnanswered) redirect(settingsPaths.notifications(handle));
  if (noticePage === 'webhooks') {
    try {
      const [subs, dels, events] = await Promise.all([
        apiFetch<WebhookSubscriptionDto[]>('/platform/webhooks'),
        apiFetch<WebhookDeliveryDto[]>('/platform/webhook-deliveries'),
        apiFetch<WebhookEventDto[]>('/platform/webhook-events'),
      ]);
      subscriptions = subs.data;
      deliveries = dels.data;
      eventTypes = events.data;
    } catch (error) {
      subscriptions = orNoList<typeof subscriptions>([])(error);
      deliveries = [];
      eventTypes = [];
    }
  }

  const places = organizationId === null ? null : {
    organizationId, security: settingsPaths.security(handle), policies: settingsPaths.networkPolicies(handle),
  };
  let securityView: SecurityView | undefined;
  if (securityPart && places) {
    const rest = section?.slice(securityPart === 'security' ? 2 : 1) ?? [];
    try {
      securityView = await readSecurityView(securityPart, rest, async (path) => (await apiFetch<never>(path)).data);
    } catch (error) {
      if (!isNoAnswer(error)) throw error;
      return <KeepScreen key={key} instead={<SessionUnreadable error={error} />} />;
    }
    // Gone, or never there: the list is where to look.
    if (!securityView) redirect(places.policies);
  }

  const people = active === USERS && securityPart === null;
  // Same reasoning as the webhook reads: fetched only for the section that
  // shows them, so eighteen other sections do not pay for it.
  let partnerAccess: PartnerAccessDto[] = [];
  let partnerRights: { grantable: PermissionDto[]; holding: readonly string[] } | undefined;
  let staff: StaffMemberDto[] = [];
  let staffOverview: StaffOverviewDto | null = null;
  if (people) {
    // A 403 is an answer: this person may read names and change nothing.
    staffOverview = await apiFetch<StaffOverviewDto>('/auth/organization/users')
      .then(({ data }) => data)
      .catch((error: unknown) => {
        if (isNoAnswer(error) || (error instanceof ApiError && error.status === 403)) return orNoList(null)(error);
        throw error;
      });
  }
  if (people && !staffOverview && !listUnanswered) {
    try {
      staff = (await apiFetch<StaffMemberDto[]>('/auth/staff')).data;
    } catch (error) {
      staff = orNoList<typeof staff>([])(error);
    }
  }

  /** The roles, for somebody who may read the organisation's people; a refusal leaves them out. */
  let roles: RolesOverview | null = null;
  const inRoles = people && section?.[1] === 'roles' && section.length > 2;
  if (people && session.permissions.includes('organization.users.read')) {
    roles = await apiFetch<RolesOverview>('/auth/organization/roles').then(({ data }) => data, orNoList(null));
  }
  const roleView = inRoles && roles ? roleAt(section?.slice(2) ?? [], roles.roles) : undefined;
  const canManageRoles = session.permissions.includes('organization.users.manage');
  // A role that is gone, or one to write by somebody who may not: the list is where to look.
  if (inRoles && !listUnanswered && (!roleView || (!roleView.role && !canManageRoles))) {
    redirect(usersPath(handle));
  }

  if (people) {
    try {
      partnerAccess = (await apiFetch<PartnerAccessDto[]>('/auth/partner-access')).data;
      if (partnerAccess.length > 0 && session.permissions.includes('store.partners.manage')) {
        partnerRights = {
          grantable: (await apiFetch<PermissionDto[]>('/auth/grantable-permissions')).data,
          holding: session.permissions,
        };
      }
    } catch (error) {
      partnerAccess = orNoList<typeof partnerAccess>([])(error);
    }
  }

  /**
   * Domains, read only for its own section.
   *
   * This section used to be a route of its own at `/settings/domains`, which
   * SHADOWED the catch-all: opening it left the settings overlay entirely, so
   * the rail vanished, nothing was selected, and the only way back was the
   * browser's back button. The tree is the product here — a section that
   * escapes it is a section a merchant loses their place in.
   */
  let domains: DomainDto[] = [];
  let domainsSetUp = true;
  if (active === 'domains') {
    try {
      const answer = await apiFetch<{ domains: DomainDto[]; setUp: boolean }>('/storefront/domains');
      domains = answer.data.domains;
      domainsSetUp = answer.data.setUp;
    } catch (error) {
      domains = orNoList<typeof domains>([])(error);
    }
  }

  const parts = partReader();
  const policies =
    (active === 'policies' ? await parts.read<readonly PolicyDto[]>('policies', '/content/policies') : null) ?? [];

  /** Real rows behind two sections that used to claim they were not built. */
  let locations: LocationSettingsDto[] = [];
  if (active === 'locations') {
    try {
      // Every location, archived included — this screen manages them, and a
      // picker's "active only" list would hide the ones you came here to restore.
      locations = (await apiFetch<LocationSettingsDto[]>('/inventory/locations/all')).data;
    } catch (error) {
      locations = orNoList<typeof locations>([])(error);
    }
  }

  let customData: CustomData | undefined;
  if (active === 'custom_data') {
    const view = customDataView(section?.slice(1) ?? []);
    if (view === undefined) redirect(settingsPaths.customData(handle));
    const read = <T,>(path: string) => apiFetch<readonly T[]>(path).then(({ data }) => data, orNone(null));
    const [fields, contentTypes, hidden, erased, reaches] = await Promise.all([
      read<CustomFieldDefinition>('/content/field-definitions'),
      read<ContentTypeChoice>('/content/metaobject-definitions?limit=250'),
      view ? read<HiddenFieldDto>(`/content/hidden-fields/${view.owner}`) : null,
      view && view.field === null ? read<ErasedFieldDto>(`/content/field-erasures/${view.owner}`) : null,
      view?.field ? read<CustomData['reaches'][number]>(`/content/field-reach/${view.owner}`) : null,
    ]);
    // Deleted, or never there: the list is where to look for what is.
    if (view?.field && view.field !== 'create' && fields && !fields.some(({ id }) => id === view.field)) {
      redirect(settingsPaths.entityMetafields(handle, view.owner));
    }
    customData = {
      view, fields, contentTypes, hidden: hidden ?? [], erased: erased ?? [], reaches: reaches ?? [],
      canPublish: session.permissions.includes('content.publish'),
    };
  }

  let visitors: VisitorSettings | undefined;
  const visitorPage = visitorPageAt(active, section?.slice(1) ?? []);
  if (visitorPage) {
    const inEvents = active === 'customer_events';
    const mayWritePolicies = !closed.includes('policies') && available.has('content');
    const [privacy, pixels, written] = await Promise.all([
      apiFetch<PrivacyDto>('/storefront/privacy').then(({ data }) => data),
      inEvents ? apiFetch<readonly PixelDto[]>('/storefront/pixels').then(({ data }) => data) : [],
      !inEvents && mayWritePolicies
        ? apiFetch<readonly PolicyDto[]>('/content/policies').then(({ data }) => data, orNone(null))
        : null,
    ]).catch((error: unknown) => {
      listUnanswered = error;
      return [null, [], null] as const;
    });
    if (visitorPage.kind === 'pixel' && privacy && !pixels.some(({ id }) => id === visitorPage.id)) {
      redirect(settingsPaths.customerEvents(handle));
    }
    if (privacy) {
      visitors = {
        page: visitorPage,
        privacy,
        pixels,
        policyWritten: written?.find(({ policyType }) => policyType === 'privacy')?.published ?? null,
        canChangePixels: session.permissions.includes('store.themes.manage'),
      };
    }
  }

  let installedApps: InstalledAppDto[] = [];
  if (active === 'apps') {
    try {
      installedApps = (await apiFetch<InstalledAppDto[]>('/apps/installations')).data;
    } catch (error) {
      installedApps = orNoList<typeof installedApps>([])(error);
    }
  }

  let charges: AppChargeDto[] = [];
  if (active === 'billing') {
    try {
      charges = (await apiFetch<AppChargeDto[]>('/billing/charges')).data;
    } catch (error) {
      charges = orNoList<typeof charges>([])(error);
    }
  }

  /**
   * Shipping and payments, each tolerated as absent.
   *
   * A module a store has not enabled answers 403, and a settings overlay that
   * fails to render because one section's module is off would take every other
   * section down with it.
   */
  /**
   * NULL when the list could not be read, an empty array when there genuinely
   * is nothing. The difference matters: "no payment methods" tells a merchant
   * their checkout is broken, and showing that because a module is disabled or
   * a session is unscoped is a false alarm about the most alarming thing on the
   * screen.
   */
  const [shippingRates, paymentMethods] = await Promise.all([
    apiFetch<ShippingRateDto[]>('/delivery/shipping-rates')
      .then((response) => response.data)
      .catch(orNone(null)),
    apiFetch<PaymentMethodDto[]>('/payments/payment-methods')
      .then((response) => response.data)
      .catch(orNone(null)),
  ]);

  const named = section?.[1];
  const recordId = named && WITH_RECORDS.has(active) && !(active === USERS && ['new', 'roles', 'security'].includes(named)) ? named : null;
  if (recordId && !listUnanswered && !parts.unread.length) {
    const there =
      active === 'domains' ? domains.some(({ id }) => id === recordId)
        : active === 'policies' ? policies.some((policy) => policySlug(policy) === recordId)
          : peopleOf(staffOverview ?? { people: [] }, store.id).some(({ userId }) => userId === recordId);
    // Gone, or never there: the list is where to look.
    if (!there) redirect(settingsPaths.section(handle, active));
  }

  const screen = (
    <StoreSettings
      // Named for `KeepScreen`, which draws it beside its own lines.
      key="settings"
      handle={handle}
      storeName={profile?.name ?? store.name}
      hiddenSections={hiddenSections}
      sells={available.has('catalog')}
      // From the organisation record, not a literal. The hardcoded value
      // happened to match the seed data, which is exactly why it survived.
      organizationName={profile?.organizationName ?? ''}
      organizationId={organizationId}
      storeCount={session.stores.length}
      section={active}
      contributed={contributed}
      effective={effective}
      subscriptions={subscriptions}
      deliveries={deliveries}
      eventTypes={eventTypes}
      canManage={session.permissions.includes('store.webhooks.manage')}
      notifications={{ page: noticePage, overview, canRead: readsSettings }}
      partnerAccess={partnerAccess}
      partnerRights={partnerRights}
      canManagePartners={session.permissions.includes('store.partners.manage')}
      installedApps={installedApps}
      canManageApps={session.permissions.includes('store.apps.manage')}
      charges={charges}
      shippingRates={shippingRates}
      paymentMethods={paymentMethods}
      canApproveCharges={session.permissions.includes('store.billing.approve')}
      policies={policies}
      policiesUnread={parts.unread.includes('policies')}
      staff={staff}
      staffOverview={staffOverview}
      roles={roles}
      roleView={roleView}
      inviting={section?.[0] === USERS && section[1] === 'new' && staffOverview !== null}
      canManageRoles={canManageRoles}
      contactDetails={section?.[0] === 'general' && section[1] === CONTACT}
      page={settingsPage}
      business={business ? { ...business, countryName: countryNames(business.countryCode) } : null}
      hasShopFields={available.has('content') && session.permissions.includes('content.read')}
      recordId={recordId}
      security={securityView && places ? { view: securityView, places } : undefined}
      listFirst={!section?.length}
      viewerId={session.userId}
      locale={session.locale ?? 'en'}
      storeId={store.id}
      locations={locations}
      countries={profile?.choices.countries ?? []}
      customData={customData}
      visitors={visitors}
      domains={domains}
      domainsSetUp={domainsSetUp}
      platformHost={storeAddress(handle, process.env)}
      storeDomain={storeAddress(handle, process.env) ?? undefined}
      profile={profile}
      canManageSettings={session.permissions.includes('store.settings.manage')}
      canPublishContent={['content.manage', 'content.publish'].every((key) => session.permissions.includes(key))}
      canManageInventory={session.permissions.includes('inventory.manage')}
    />
  );
  if (listUnanswered) return unread(listUnanswered);
  // Read in part, it would take away what is open; a first visit gets what there
  // is. So does somebody who has just lost a right, if the section itself was read.
  const whole = parts.unread.length === 0 && (!customData || Boolean(customData.fields && customData.contentTypes));
  const rights = whole ? CHANGING.filter((right) => session.permissions.includes(right)) : undefined;
  return unanswered || parts.unread.length > 0
    ? <KeepScreen key={key} instead={screen} rights={rights} />
    : <KeepScreen key={key} screen={screen} rights={rights} />;
}, async ({ params }) => screenKey((await params).section)));
