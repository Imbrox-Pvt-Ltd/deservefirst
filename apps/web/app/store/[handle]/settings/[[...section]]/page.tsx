/**
 * Web · app/store/[handle]/settings/[[...section]]/page.tsx
 * The settings overlay, deep-linkable per section (§8.5). An optional catch-all
 * so `/settings` and `/settings/general` both resolve, and every one of the 19
 * sections has its own shareable URL.
 * Layer: web.
 */

import { storeAddress } from '@deservefirst/config';
import { redirect } from 'next/navigation';

import {
  availableModuleIds,
  closedSettings,
  organizationPaths,
  settingsEntry,
  settingsPaths,
  storePaths,
  type CustomFieldDefinition,
} from '@deservefirst/contracts';

import { signInUrl } from '../../../../../lib/auth-entry';

import { ApiError, apiFetch } from '../../../../../lib/api';
import { customDataView } from '../../../../../lib/custom-data-paths';
import { localChoices } from '../../../../../lib/local-choices';
import { availableSettings, hiddenSettingsSections, isSettingsSection } from '../../../../../lib/settings-sections';
import { moduleAccess } from '../../../../../lib/module-access';
import { SessionUnreadable } from '../../../../../components/SessionUnreadable';
import { readSession } from '../../../../../lib/stores';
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
import type { LocationSettingsDto } from '../../../../../components/LocationSettings';
import type { StaffMemberDto } from '../../../../../components/StaffSettings';
import type { StaffOverviewDto } from '../../../../../lib/staff-access';
import type {
  ResolvedSettingDto,
  SettingDto,
  WebhookDeliveryDto,
  AppChargeDto,
  InstalledAppDto,
  PartnerAccessDto,
  WebhookEventDto,
  WebhookSubscriptionDto,
} from '../../../../../lib/types';

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ handle: string; section?: string[] }>;
}) {
  const { handle, section } = await params;
  const active = section?.[0] ?? 'general';

  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl());
  const { session } = read;

  const store = session.stores.find((entry) => entry.handle === handle);
  // A handle this operator has no membership for is a 404 to them, not a
  // silent fallback to whichever store happens to be first.
  if (!store) redirect('/');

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
  } catch {
    profile = null;
  }

  const available = availableModuleIds(await moduleAccess());
  const closed = closedSettings(session.permissions);
  // An address of a section this person cannot use leads to one they can.
  if (closed.includes(active)) {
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
  } catch {
    // The settings screen must still open when the API is down; an empty form
    // is better than a stack trace where the settings should be.
    contributed = [];
    effective = [];
  }

  // Asked rather than inferred: a seat that may not see the organization is
  // refused here, and then its row is not offered either.
  const organizationId = await apiFetch<{ id: string }>('/auth/organization').then(
    ({ data }) => data.id,
    () => null,
  );
  // It has a screen of its own, beside every store rather than inside one.
  if (active === 'organization-details' && organizationId) {
    redirect(organizationPaths.details(organizationId));
  }
  const hiddenSections = [...closed, ...hiddenSettingsSections(contributed, available, organizationId)];
  if (!isSettingsSection(active, hiddenSections)) redirect(settingsPaths.general(handle));
  if (profile) profile = { ...profile, choices: localChoices(profile, session.locale ?? 'en') };

  // Fetched only for the section that shows them. Every section paying for the
  // delivery log is three wasted round trips on the eighteen that never use it.
  let subscriptions: WebhookSubscriptionDto[] = [];
  let deliveries: WebhookDeliveryDto[] = [];
  let eventTypes: WebhookEventDto[] = [];
  if (active === 'notifications') {
    try {
      const [subs, dels, events] = await Promise.all([
        apiFetch<WebhookSubscriptionDto[]>('/platform/webhooks'),
        apiFetch<WebhookDeliveryDto[]>('/platform/webhook-deliveries'),
        apiFetch<WebhookEventDto[]>('/platform/webhook-events'),
      ]);
      subscriptions = subs.data;
      deliveries = dels.data;
      eventTypes = events.data;
    } catch {
      subscriptions = [];
      deliveries = [];
      eventTypes = [];
    }
  }

  // Same reasoning as the webhook reads: fetched only for the section that
  // shows them, so eighteen other sections do not pay for it.
  let partnerAccess: PartnerAccessDto[] = [];
  let grantable: { key: string; label: string }[] = [];
  let staff: StaffMemberDto[] = [];
  let staffOverview: StaffOverviewDto | null = null;
  if (active === 'organization-account') {
    // A 403 is an answer: this person may read names and change nothing.
    staffOverview = await apiFetch<StaffOverviewDto>('/auth/organization/users')
      .then(({ data }) => data)
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 403) return null;
        throw error;
      });
  }
  if (active === 'organization-account' && !staffOverview) {
    try {
      staff = (await apiFetch<StaffMemberDto[]>('/auth/staff')).data;
    } catch {
      staff = [];
    }
  }

  if (active === 'organization-account') {
    // Read separately rather than together: one Promise.all around both means
    // a failure fetching the checkbox list also erases the list of partners
    // holding keys to the store, which is the more important of the two.
    try {
      partnerAccess = (await apiFetch<PartnerAccessDto[]>('/auth/partner-access')).data;
    } catch {
      partnerAccess = [];
    }
    try {
      grantable = (await apiFetch<{ key: string; label: string }[]>('/auth/grantable-permissions')).data;
    } catch {
      grantable = [];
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
    } catch {
      domains = [];
    }
  }

  let policies: PolicyDto[] = [];
  if (active === 'policies') {
    try {
      policies = (await apiFetch<PolicyDto[]>('/content/policies')).data;
    } catch {
      policies = [];
    }
  }

  /** Real rows behind two sections that used to claim they were not built. */
  let locations: LocationSettingsDto[] = [];
  if (active === 'locations') {
    try {
      // Every location, archived included — this screen manages them, and a
      // picker's "active only" list would hide the ones you came here to restore.
      locations = (await apiFetch<LocationSettingsDto[]>('/inventory/locations/all')).data;
    } catch {
      locations = [];
    }
  }

  let customData: CustomData | undefined;
  if (active === 'custom_data') {
    const view = customDataView(section?.slice(1) ?? []);
    if (view === undefined) redirect(settingsPaths.customData(handle));
    const read = <T,>(path: string) => apiFetch<readonly T[]>(path).then(({ data }) => data, () => null);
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

  let installedApps: InstalledAppDto[] = [];
  if (active === 'apps') {
    try {
      installedApps = (await apiFetch<InstalledAppDto[]>('/apps/installations')).data;
    } catch {
      installedApps = [];
    }
  }

  let charges: AppChargeDto[] = [];
  if (active === 'billing') {
    try {
      charges = (await apiFetch<AppChargeDto[]>('/billing/charges')).data;
    } catch {
      charges = [];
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
      .catch(() => null),
    apiFetch<PaymentMethodDto[]>('/payments/payment-methods')
      .then((response) => response.data)
      .catch(() => null),
  ]);

  return (
    <StoreSettings
      handle={handle}
      storeName={profile?.name ?? store.name}
      hiddenSections={hiddenSections}
      sells={available.has('catalog')}
      // From the organisation record, not a literal. The hardcoded value
      // happened to match the seed data, which is exactly why it survived.
      organizationName={profile?.organizationName ?? ''}
      storeCount={session.stores.length}
      section={active}
      contributed={contributed}
      effective={effective}
      subscriptions={subscriptions}
      deliveries={deliveries}
      eventTypes={eventTypes}
      canManage={session.permissions.includes('store.webhooks.manage')}
      partnerAccess={partnerAccess}
      grantable={grantable}
      canManagePartners={session.permissions.includes('store.partners.manage')}
      installedApps={installedApps}
      canManageApps={session.permissions.includes('store.apps.manage')}
      charges={charges}
      shippingRates={shippingRates}
      paymentMethods={paymentMethods}
      canApproveCharges={session.permissions.includes('store.billing.approve')}
      policies={policies}
      staff={staff}
      staffOverview={staffOverview}
      viewerId={session.userId}
      locale={session.locale ?? 'en'}
      storeId={store.id}
      locations={locations}
      countries={profile?.choices.countries ?? []}
      customData={customData}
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
}
