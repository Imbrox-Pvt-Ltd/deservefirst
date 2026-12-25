'use client';

/**
 * Web · components/StoreSettings.tsx
 * The store's settings: the list of sections and the one that is open, each at
 * an address of its own (§8.5). Fields are
 * generated from module-contributed settings schemas (§31.9): no module adds a
 * settings page, it declares a schema and the runtime renders it.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { organizationPaths, settingsPaths } from '@deservefirst/contracts';

import type {
  ResolvedSettingDto,
  SettingDto,
  SettingSource,
  StoreProfileDto,
  AppChargeDto,
  InstalledAppDto,
  PartnerAccessDto,
  PermissionDto,
  WebhookDeliveryDto,
  WebhookEventDto,
  WebhookSubscriptionDto,
} from '../lib/types';
import {
  PaymentSettings,
  ShippingSettings,
  type PaymentMethodDto,
  type ShippingRateDto,
} from './CommerceSettings';
import { NotificationSettings, notificationTitle, type NotificationView } from './NotificationSettings';
import { LanguageSettings } from './LanguageSettings';
import { StoreContactDetails, StoreProfileSettings } from './StoreProfileSettings';
import { DomainBadges, DomainSettings, type DomainDto } from './DomainSettings';
import { PolicyBadge, PolicyEditor, PolicySettings, UnreadPolicies, type PolicyDto } from './PolicySettings';
import { LocationSettings, type LocationSettingsDto } from './LocationSettings';
import { VisitorSettings } from './VisitorSettings';
import { visitorHead, type VisitorSettings as VisitorSettingsData } from '../lib/visitor-settings';
import { CustomDataSettings, customDataHead, type CustomData } from './CustomDataSettings';
import type { StaffOverviewDto } from '../lib/staff-access';
import { StaffSettings, type StaffMemberDto } from './StaffSettings';
import { PermissionSummary } from './staff/PermissionSummary';
import { PersonActions } from './staff/PersonActions';
import { RoleEditor } from './staff/RoleEditor';
import { RolesList } from './staff/RolesList';
import { usersPath, type RolesOverview, type RoleView } from '../lib/roles';
import { roleLabel } from '../lib/staff-access';
import type { SecurityPlaces, SecurityView } from '../lib/organization-security';
import { SecurityPages, securityHead } from './security/SecurityPages';
import type { SettingsPage } from '../lib/settings-pages';
import type { OrganizationEntityDto } from './OrganizationDetails';
import { SettingsPageBody, settingsPageHead } from './settings-pages';
import { PartnerAccessSettings } from './PartnerAccessSettings';
import { InstalledApps } from './InstalledApps';
import { AppCharges } from './AppCharges';
import { resetSetting, saveSetting } from '../app/actions/settings';
import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Checkbox,
  InlineStack,
  Select,
  SettingsCard,
  SettingsScreen,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import type { Translator } from '@deservefirst/ui';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { policySlug } from '../lib/policy-slug';
import { policyWords, settingGroup, settingWords } from '../lib/declared-words';

/** From here up the settings list stands beside the section, as in the kit's `df-settings`. */
const BESIDE_THE_LIST = '(min-width: 1101px)';

export interface StoreSettingsProps {
  readonly handle: string;
  readonly storeName: string;
  readonly organizationName: string;
  /** Null when this seat may not see the organization; its row is not there then. */
  readonly organizationId?: string | null;
  readonly storeCount: number;
  readonly section: string;
  readonly contributed: readonly SettingDto[];
  /** Each declared setting's resolved value, and which level supplied it. */
  readonly effective: readonly ResolvedSettingDto[];
  readonly subscriptions: readonly WebhookSubscriptionDto[];
  readonly deliveries: readonly WebhookDeliveryDto[];
  readonly eventTypes: readonly WebhookEventDto[];
  readonly canManage: boolean;
  /** Read only for its own section. */
  readonly notifications?: NotificationView;
  readonly partnerAccess: readonly PartnerAccessDto[];
  readonly canManagePartners: boolean;
  /** What a store may give a partner, and what the reader holds of it. */
  readonly partnerRights?: { readonly grantable: readonly PermissionDto[]; readonly holding: readonly string[] };
  readonly installedApps: readonly InstalledAppDto[];
  readonly canManageApps: boolean;
  readonly charges: readonly AppChargeDto[];
  readonly shippingRates: readonly ShippingRateDto[] | null;
  readonly paymentMethods: readonly PaymentMethodDto[] | null;
  readonly canApproveCharges: boolean;
  readonly policies: readonly PolicyDto[];
  /** The list is empty because nobody answered, not because there are none. */
  readonly policiesUnread?: boolean;
  readonly staff: readonly StaffMemberDto[];
  /** Null for somebody who may not manage staff. */
  readonly staffOverview: StaffOverviewDto | null;
  /** Null for somebody who may not read the organisation's people. */
  readonly roles?: RolesOverview | null;
  /** The page inside Users that is open: inviting, or one role. */
  readonly inviting?: boolean;
  readonly roleView?: RoleView;
  readonly canManageRoles?: boolean;
  /** A page inside General or Organization: the shop's fields, the brand, the log, a company. */
  readonly page?: SettingsPage | null;
  /** The company this store trades as. Null when there is none, or it is not this person's to see. */
  readonly business?: OrganizationEntityDto | null;
  /** Whether fields on the shop itself can be read here. */
  readonly hasShopFields?: boolean;
  /** The contact details, a page inside General. */
  readonly contactDetails?: boolean;
  /** The one record of the section that has the page, as the address names it: a person, a domain, a policy. */
  readonly recordId?: string | null;
  /** A page about the organization's security, instead of the people. */
  readonly security?: { readonly view: SecurityView; readonly places: SecurityPlaces };
  /** No section was asked for. */
  readonly listFirst?: boolean;
  readonly viewerId: string;
  readonly locale: string;
  readonly storeId: string;
  readonly locations: readonly LocationSettingsDto[];
  /** From the store profile's own list, so both screens offer the same set. */
  readonly countries: readonly { value: string; label: string }[];
  /** Read only for its own section. */
  readonly customData?: CustomData;
  /** Customer privacy or customer events, read only for the two of them. */
  readonly visitors?: VisitorSettingsData;
  readonly domains: readonly DomainDto[];
  readonly domainsSetUp: boolean;
  /** The hostname this store always answers on, whatever else is connected. */
  readonly platformHost: string | null;
  /** Shown under the store name in the rail, as the reference does. */
  readonly storeDomain?: string;
  readonly hiddenSections: readonly string[];
  /** False when the store has no catalog, so nothing in it has a price. */
  readonly sells: boolean;
  /** The store record's own fields. Null when the read failed. */
  readonly profile: StoreProfileDto | null;
  readonly canManageSettings: boolean;
  /** A policy is public as soon as it is saved, so writing one is publishing. */
  readonly canPublishContent: boolean;
  /** Locations belong to inventory, and follow its permission. */
  readonly canManageInventory: boolean;
}

/**
 * There is deliberately no list of "core fields" here any more.
 *
 * There was one: six General fields and a language, declared in this file and
 * posted to the layered-settings endpoint, which refused every one of them —
 * "No module declares a setting called …" — because nothing did. The screen
 * never showed the 422, so the fields looked editable and silently did nothing.
 *
 * A field now comes from exactly one of two places: a module's manifest, which
 * the platform serves and stores, or the store record itself through
 * `StoreProfileSettings`. Anything invented in a component is a field with
 * nowhere to save.
 */

/**
 * The one card heading the store's own fields and a module's share.
 *
 * Matched by title because that is what a module declares — there is no id for
 * a settings card, and inventing one would be a contract change for a single
 * screen.
 */
const SHARED_DEFAULTS_GROUP = 'Store defaults';

const SELLING_POLICIES = new Set(['refund', 'shipping', 'subscription']);

export function StoreSettings({
  handle,
  storeName,
  organizationName,
  organizationId = null,
  storeCount,
  section,
  subscriptions,
  deliveries,
  eventTypes,
  canManage,
  notifications,
  partnerAccess,
  canManagePartners,
  partnerRights,
  installedApps,
  canManageApps,
  charges,
  canApproveCharges,
  shippingRates,
  paymentMethods,
  contributed,
  effective,
  policies,
  policiesUnread = false,
  staff,
  staffOverview,
  roles = null,
  inviting = false,
  roleView,
  canManageRoles = false,
  page = null,
  business = null,
  hasShopFields = false,
  contactDetails = false,
  recordId = null,
  security,
  listFirst = false,
  viewerId,
  locale,
  storeId,
  locations,
  countries,
  customData,
  visitors,
  domains,
  domainsSetUp,
  platformHost,
  storeDomain,
  hiddenSections,
  sells,
  profile,
  canManageSettings,
  canPublishContent,
  canManageInventory,
}: StoreSettingsProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  const t = useTranslate();
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  // Leaving the field is what saves it, so a save on its way is not a loss.
  useUnsavedChanges(Object.keys(values).length > 0 && !pending);
  const go = useGuardedPush();

  // Core fields first, then whatever modules contributed into the same group —
  // a module extends an existing group rather than adding a page of its own.
  // Only what modules declared for this section. `group` is matched
  // case-insensitively because it is hand-written in a manifest and a capital
  // letter used to make a real setting invisible — see `settings-groups-resolve`.
  const fields = contributed.filter(
    (setting) => setting.group.toLowerCase() === section.toLowerCase(),
  );

  const bySection = new Map<string, SettingDto[]>();
  for (const field of fields) {
    const list = bySection.get(field.section) ?? [];
    list.push(field);
    bySection.set(field.section, list);
  }

  const resolved = new Map(effective.map((entry) => [entry.key, entry]));

  /**
   * Local edits win while typing; otherwise the resolved value, whatever level
   * supplied it. Falling back to the DECLARED default would show the module's
   * value while the platform had set another — the field would look wrong and
   * saving it would "change" nothing.
   */
  const valueOf = (field: SettingDto) => {
    if (values[field.key] !== undefined) return values[field.key]!;
    const entry = resolved.get(field.key);
    const value = entry ? entry.value : field.defaultValue;
    return (value ?? '') as string | boolean;
  };

  const set = (key: string, value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: value }));

  const commit = (field: SettingDto, value: string | boolean) =>
    startTransition(async () => {
      const result = await saveSetting(handle, field.key, value);
      setError(result.ok ? null : (result.error ?? t('settings.saveFailed')));
      if (result.ok) {
        setValues((current) => {
          const next = { ...current };
          delete next[field.key];
          return next;
        });
        router.refresh();
      }
    });

  const reset = (field: SettingDto) =>
    startTransition(async () => {
      const result = await resetSetting(handle, field.key);
      setError(result.ok ? null : (result.error ?? t('state.actionFailed')));
      if (result.ok) {
        setValues((current) => {
          const next = { ...current };
          delete next[field.key];
          return next;
        });
        router.refresh();
      }
    });

  // The organization has a screen outside the store.
  const hrefOf = (next: string) =>
    next === 'organization-details' && organizationId
      ? organizationPaths.details(organizationId)
      : settingsPaths.section(handle, next);

  // Beside the list there is always a section open, and the address says which.
  // A phone shows the list by itself.
  const first = listFirst ? settingsPaths.section(handle, section) : null;
  useEffect(() => {
    if (first && window.matchMedia(BESIDE_THE_LIST).matches) router.replace(first, { scroll: false });
  }, [first, router]);

  const usersHref = usersPath(handle);
  // Network policies are on the list themselves; the security page is a part of Users.
  const inside = inviting || roleView !== undefined || (security !== undefined && section === 'organization-account');
  const safe = security && securityHead(t, security.view, security.places);
  const role = roleView?.role;
  const own = customData ? customDataHead(t, handle, customData) : visitors ? visitorHead(t, handle, visitors) : null;
  const contact = contactDetails && section === 'general';
  const domain = section === 'domains' ? domains.find(({ id }) => id === recordId) : undefined;
  const policy = section === 'policies' ? policies.find((entry) => policySlug(entry) === recordId) : undefined;
  const person = section === 'organization-account' && recordId
    ? staffOverview?.people.find(({ userId }) => userId === recordId)
    : undefined;
  const record = domain ? domain.host
    : policy ? policyWords(t, policy).title
      : person ? (person.name ?? person.email) : null;
  const notice = section === 'notifications' ? notifications?.page : null;
  const head = page ? settingsPageHead(t, handle, page) : null;
  const title = safe ? safe.title : head ? head.title : record ? record : notice ? notificationTitle(t, notice) : own ? own.title : contact ? t('settings.general.contact') : inviting
    ? t('staff.addUsers')
    : !roleView
      ? sectionTitle(t, section)
      : role
        ? roleLabel(t, { ...role, preset: role.preset ?? null })
        : t('roles.add');

  return (
    <SettingsScreen
      activeSection={security && section === 'organization-account' ? 'organization-account/security' : section}
      title={title}
      storeHeading={section === 'general' && !contact && !page}
      storeName={storeName}
      storeCount={storeCount}
      organizationName={organizationName}
      storeDomain={storeDomain}
      hiddenSections={hiddenSections}
      listFirst={listFirst}
      listHref={settingsPaths.root(handle)}
      onList={() => go(settingsPaths.root(handle))}
      parent={safe?.parent ? { ...safe.parent, onGo: go } : head ? { ...head.parent, onGo: go } : record || notice ? { title: sectionTitle(t, section), href: settingsPaths.section(handle, section), onGo: go } : own ? { ...own.parent, onGo: go } : contact ? { title: sectionTitle(t, section), href: settingsPaths.general(handle), onGo: go } : inside ? { title: sectionTitle(t, section), href: usersHref, onGo: go } : undefined}
      titleMetadata={
        head ? head.badge : domain ? <DomainBadges domain={domain} />
          : policy ? <PolicyBadge policy={policy} />
            : role?.system ? <Badge>{t('organization.roles.builtIn')}</Badge> : undefined
      }
      actions={
        safe?.action ? (
          <Button variant="primary" icon="plus" url={safe.action.url} onClick={() => go(safe.action!.url)}>{safe.action.content}</Button>
        ) : head ? head.actions : person?.canChange && person.userId !== viewerId ? (
          <PersonActions person={person} listHref={usersHref} />
        ) : role && canManageRoles ? (
          <Button
            url={`${settingsPaths.role(handle, 'new')}/${role.id}`}
            onClick={() => go(`${settingsPaths.role(handle, 'new')}/${role.id}`)}
          >
            {t('roles.duplicate')}
          </Button>
        ) : domain?.status === 'verified' ? (
          <Button url={`https://${domain.host}`} external>{t('cms.view')}</Button>
        ) : section === 'organization-account' && !inside && !person && staffOverview?.roles.length ? (
          <Button variant="primary" url={`${usersHref}/new`} onClick={() => go(`${usersHref}/new`)}>
            {t('staff.addUsers')}
          </Button>
        ) : customData?.view?.field === null && customData.fields ? (
          <Button
            variant="primary"
            url={settingsPaths.createMetafieldDefinition(handle, customData.view.owner)}
            onClick={() => go(settingsPaths.createMetafieldDefinition(handle, customData.view!.owner))}
          >
            {t('customField.addDefinition')}
          </Button>
        ) : undefined
      }
      sectionHref={hrefOf}
      onNavigate={(next) => go(hrefOf(next))}
    >
      {error ? (
        <Banner tone="critical" title={t('settings.saveFailed.title')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      {contact && profile ? (
        <StoreContactDetails
          handle={handle}
          profile={profile}
          canManage={canManageSettings}
          policiesHref={hiddenSections.includes('policies') ? null : settingsPaths.policies(handle)}
        />
      ) : null}

      {page ? <SettingsPageBody handle={handle} page={page} canManage={canManageSettings} onGo={go} /> : null}

      {section === 'general' && !contact && !page && profile ? (
        <StoreProfileSettings
          handle={handle}
          profile={profile}
          canManage={canManageSettings}
          sells={sells}
          onGo={go}
          business={business}
          organizationId={organizationId}
          hasShopFields={hasShopFields}
          defaultsExtra={!bySection.has(SHARED_DEFAULTS_GROUP) ? undefined : bySection.get(SHARED_DEFAULTS_GROUP)!.map((field) => (
            <SettingField
              key={`${field.moduleId}.${field.key}`}
              field={field}
              value={valueOf(field)}
              resolved={resolved.get(field.key)}
              pending={pending}
              canManage={canManageSettings}
              onChange={(value) => set(field.key, value)}
              onCommit={(value) => commit(field, value)}
              onReset={() => reset(field)}
            />
          ))}
        />
      ) : null}

      {section === 'languages' && profile ? (
        <LanguageSettings handle={handle} profile={profile} canManage={canManageSettings} />
      ) : null}

      {section === 'locations' ? (
        <LocationSettings
          handle={handle}
          locations={locations}
          countries={countries}
          canManage={canManageInventory}
        />
      ) : null}

      {section === 'custom_data' && customData ? (
        <CustomDataSettings handle={handle} data={customData} />
      ) : null}

      {visitors ? (
        <VisitorSettings handle={handle} settings={visitors} canManage={canManageSettings} onGo={go} />
      ) : null}

      {section === 'policies' && policiesUnread ? (
        <UnreadPolicies />
      ) : policy ? (
        <PolicyEditor key={policy.policyType} handle={handle} policy={policy} canManage={canPublishContent} />
      ) : section === 'policies' ? (
        <PolicySettings
          handle={handle}
          // A policy about orders is only for a store that takes them, or one that wrote it.
          policies={policies.filter(
            (policy) => sells || policy.published || !SELLING_POLICIES.has(policy.policyType),
          )}
          canManage={canPublishContent}
          onGo={go}
        />
      ) : null}

      {section === 'domains' ? (
        <DomainSettings handle={handle} domains={domains} platformHost={platformHost} setUp={domainsSetUp} open={domain} onGo={go} />
      ) : null}

      {section === 'notifications' && notifications ? (
        <NotificationSettings
          handle={handle}
          view={notifications}
          profile={profile}
          canManageSettings={canManageSettings}
          onGo={go}
          subscriptions={subscriptions}
          deliveries={deliveries}
          eventTypes={eventTypes}
          canManage={canManage}
        />
      ) : null}

      {section === 'shipping' ? (
        <ShippingSettings handle={handle} rates={shippingRates} />
      ) : null}

      {section === 'payments' ? (
        <PaymentSettings handle={handle} methods={paymentMethods} />
      ) : null}

      {section === 'billing' ? (
        <AppCharges handle={handle} charges={charges} canApprove={canApproveCharges} />
      ) : null}

      {section === 'apps' ? (
        <InstalledApps handle={handle} installed={installedApps} canManage={canManageApps} />
      ) : null}

      {security ? <SecurityPages view={security.view} places={security.places} onGo={go} /> : null}

      {section === 'organization-account' && !roleView && !security ? (
        <StaffSettings
          staff={staff}
          overview={staffOverview}
          viewerId={viewerId}
          storeId={storeId}
          adding={inviting}
          handle={handle}
          personId={person?.userId}
          onGo={go}
        />
      ) : null}

      {person && roles ? <PermissionSummary offered={roles.grantable} held={person.permissions} own={person.userId === viewerId} /> : null}

      {roles && roleView ? (
        <RoleEditor
          key={`${role?.id ?? 'new'} ${roleView.copyOf?.id ?? ''}`}
          handle={handle}
          overview={roles}
          view={roleView}
          canManage={canManageRoles}
        />
      ) : null}

      {roles && section === 'organization-account' && !inside && !person ? (
        <RolesList handle={handle} overview={roles} canManage={canManageRoles} />
      ) : null}

      {section === 'organization-account' && !inside && !person ? (
        <PartnerAccessSettings
          handle={handle}
          access={partnerAccess}
          canManage={canManagePartners}
          grantable={partnerRights?.grantable ?? []}
          holding={partnerRights?.holding ?? []}
        />
      ) : null}

      {contact || record || page ? null : [...bySection.entries()]
          // Already rendered inside the store's own defaults card above.
          .filter(([group]) => !(section === 'general' && profile && group === SHARED_DEFAULTS_GROUP))
          .map(([group, groupFields]) => (
          <SettingsCard key={group} title={settingGroup(t, group)}>
            <BlockStack gap="300">
              {groupFields.map((field) => (
                <SettingField
                  key={`${field.moduleId}.${field.key}`}
                  field={field}
                  value={valueOf(field)}
                  resolved={resolved.get(field.key)}
                  pending={pending}
                  canManage={canManageSettings}
                  onChange={(value) => set(field.key, value)}
                  onCommit={(value) => commit(field, value)}
                  onReset={() => reset(field)}
                />
              ))}
            </BlockStack>
          </SettingsCard>
        ))}
    </SettingsScreen>
  );
}

/**
 * How a value's origin is described.
 *
 * Saying where a value came from is not decoration. Without it, a merchant
 * looking at an inherited value cannot tell it apart from one they chose, and
 * the first time somebody changes a platform default they get a support ticket
 * from every store that assumed the value was theirs.
 */
const SOURCE_NOTE: Record<SettingSource, string> = {
  store: 'settings.source.store',
  platform: 'settings.source.platform',
  environment: 'settings.source.environment',
  default: 'settings.source.default',
};

function SettingField({
  field,
  value,
  resolved,
  pending,
  canManage,
  onChange,
  onCommit,
  onReset,
}: {
  field: SettingDto;
  value: string | boolean;
  resolved: ResolvedSettingDto | undefined;
  pending: boolean;
  /** False when this seat may read settings but not change them. */
  canManage: boolean;
  onChange(value: string | boolean): void;
  onCommit(value: string | boolean): void;
  onReset(): void;
}) {
  const t = useTranslate();
  const words = settingWords(t, field);
  const source = resolved?.source ?? 'default';

  // A field with no resolved entry is not backed by the settings chain at all —
  // one of the core placeholders that still has nowhere to store a value.
  // Labelling it "the module default" would be a lie that reads as working.
  const managed = resolved !== undefined;
  const locked = pending || !managed || !canManage;

  const origin = managed ? (
    <InlineStack gap="200" blockAlign="center">
      <Badge tone={source === 'store' ? 'success' : undefined}>{t(SOURCE_NOTE[source])}</Badge>
      {source === 'store' && canManage ? (
        <Button variant="tertiary" disabled={pending} onClick={onReset}>
          {t('settings.resetInherited')}
        </Button>
      ) : null}
    </InlineStack>
  ) : (
    <Text as="span" tone="subdued" variant="bodySm">
      {t('settings.notStored')}
    </Text>
  );

  if (field.kind === 'boolean') {
    return (
      <BlockStack gap="150">
        <Checkbox
          label={words.label}
          helpText={words.help}
          checked={Boolean(value)}
          disabled={locked}
          // A checkbox has no blur, so the change IS the commit.
          onChange={(next) => {
            onChange(next);
            onCommit(next);
          }}
        />
        {origin}
      </BlockStack>
    );
  }

  if (field.kind === 'select' && words.options) {
    return (
      <BlockStack gap="150">
        <Select
          label={words.label}
          helpText={words.help}
          options={words.options}
          value={String(value)}
          disabled={locked}
          onChange={(next) => {
            onChange(next);
            onCommit(next);
          }}
        />
        {origin}
      </BlockStack>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
    >
      <BlockStack gap="150">
        <TextField
          label={words.label}
          helpText={words.help}
          autoComplete="off"
          type={field.kind === 'number' ? 'number' : 'text'}
          value={String(value)}
          disabled={locked}
          onChange={onChange}
          // Committed on blur rather than per keystroke: one write per edit, not
          // one per character. Enter leaves the field, so it is the same write.
          onBlur={() => managed && canManage && onCommit(value)}
        />
        {origin}
      </BlockStack>
    </form>
  );
}

/**
 * The heading of a settings page.
 *
 * Keyed by SECTION rather than assembled from the slug, so a translator sees a
 * list of page names. The fallback is the slug itself, unchanged from before:
 * an unrecognised section shows a visible identifier rather than a blank
 * heading, which is the same argument `createTranslator` makes for returning
 * the key when a translation is missing.
 */
function sectionTitle(t: Translator, section: string): string {
  const key = `settings.section.${section}`;
  const title = t(key);
  return title === key ? section : title;
}

