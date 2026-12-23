'use client';

/**
 * Web · components/StoreSettings.tsx
 * The settings overlay. Rendered above the admin, closing returns to the page
 * behind it — and it still owns a real, deep-linkable URL (§8.5). Fields are
 * generated from module-contributed settings schemas (§31.9): no module adds a
 * settings page, it declares a schema and the runtime renders it.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';


import type {
  ResolvedSettingDto,
  SettingDto,
  SettingSource,
  StoreProfileDto,
  AppChargeDto,
  InstalledAppDto,
  PartnerAccessDto,
  WebhookDeliveryDto,
  WebhookSubscriptionDto,
} from '../lib/types';
import {
  PaymentSettings,
  ShippingSettings,
  type PaymentMethodDto,
  type ShippingRateDto,
} from './CommerceSettings';
import { WebhookSettings } from './WebhookSettings';
import { StoreProfileSettings } from './StoreProfileSettings';
import { DomainSettings, type DomainDto } from './DomainSettings';
import { PolicySettings, type PolicyDto } from './PolicySettings';
import { LocationSettings, type LocationSettingsDto } from './LocationSettings';
import { CustomDataSettings } from './CustomDataSettings';
import type { StaffOverviewDto } from '../lib/staff-access';
import { StaffSettings, type StaffMemberDto } from './StaffSettings';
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

export interface StoreSettingsProps {
  readonly handle: string;
  readonly storeName: string;
  readonly organizationName: string;
  readonly storeCount: number;
  readonly section: string;
  readonly contributed: readonly SettingDto[];
  /** Each declared setting's resolved value, and which level supplied it. */
  readonly effective: readonly ResolvedSettingDto[];
  readonly subscriptions: readonly WebhookSubscriptionDto[];
  readonly deliveries: readonly WebhookDeliveryDto[];
  readonly eventTypes: readonly string[];
  readonly canManage: boolean;
  readonly partnerAccess: readonly PartnerAccessDto[];
  readonly grantable: readonly { key: string; label: string }[];
  readonly canManagePartners: boolean;
  readonly installedApps: readonly InstalledAppDto[];
  readonly canManageApps: boolean;
  readonly charges: readonly AppChargeDto[];
  readonly shippingRates: readonly ShippingRateDto[] | null;
  readonly paymentMethods: readonly PaymentMethodDto[] | null;
  readonly canApproveCharges: boolean;
  readonly policies: readonly PolicyDto[];
  readonly staff: readonly StaffMemberDto[];
  /** Null for somebody who may not manage staff. */
  readonly staffOverview: StaffOverviewDto | null;
  readonly viewerId: string;
  readonly locale: string;
  readonly storeId: string;
  readonly locations: readonly LocationSettingsDto[];
  /** From the store profile's own list, so both screens offer the same set. */
  readonly countries: readonly { value: string; label: string }[];
  readonly definitionCount: number;
  readonly domains: readonly DomainDto[];
  /** The hostname this store always answers on, whatever else is connected. */
  readonly platformHost: string;
  /** Shown under the store name in the rail, as the reference does. */
  readonly storeDomain?: string;
  readonly hiddenSections: readonly string[];
  /** The store record's own fields. Null when the read failed. */
  readonly profile: StoreProfileDto | null;
  readonly canManageSettings: boolean;
  /** Policies are content, so they follow the content permission, not settings. */
  readonly canManageContent: boolean;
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
 * Sections that render their own component rather than generated fields.
 *
 * Listed once instead of repeated as a chain of `!==` comparisons, which is how
 * the previous version worked and how a new section quietly ends up showing an
 * empty-state card underneath a screen that is already there.
 */
const SECTIONS_WITH_THEIR_OWN_SCREEN = new Set([
  'general',
  'locations',
  'custom_data',
  'shipping',
  'payments',
  'notifications',
  'organization-account',
  'apps',
  'billing',
  'domains',
  'policies',
]);

/**
 * What each unbuilt section is for.
 *
 * Written for a merchant, not a developer: somebody who opens "Taxes and
 * duties" wants to know whether this platform can charge tax, and the answer is
 * "not yet" — which is worth saying plainly rather than describing manifests.
 */
/**
 * The one card heading the store's own fields and a module's share.
 *
 * Matched by title because that is what a module declares — there is no id for
 * a settings card, and inventing one would be a contract change for a single
 * screen.
 */
const SHARED_DEFAULTS_GROUP = 'Store defaults';

const SECTION_PURPOSE: Record<string, string> = {
  'organization-details':
    'Your organisation\u2019s name, business entities and the stores under it.',
  plan: 'Which plan this store is on, and what it includes.',
  checkout: 'How the checkout behaves \u2014 what a customer is asked for, and when.',
  taxes: 'Where you are registered to collect tax, and the rates that apply.',
  markets: 'The countries you sell to, and the currency and language each one sees.',
  sales_channels: 'The places your products are listed beyond your own storefront.',
  customer_events: 'Tracking and analytics that run on your storefront.',
  privacy: 'Cookie consent and how customer data is handled.',
  languages:
    'Publishing your storefront in more than one language. The language it uses today is set under General \u2014 Store defaults.',
};

export function StoreSettings({
  handle,
  storeName,
  organizationName,
  storeCount,
  section,
  subscriptions,
  deliveries,
  eventTypes,
  canManage,
  partnerAccess,
  grantable,
  canManagePartners,
  installedApps,
  canManageApps,
  charges,
  canApproveCharges,
  shippingRates,
  paymentMethods,
  contributed,
  effective,
  policies,
  staff,
  staffOverview,
  viewerId,
  locale,
  storeId,
  locations,
  countries,
  definitionCount,
  domains,
  platformHost,
  storeDomain,
  hiddenSections,
  profile,
  canManageSettings,
  canManageContent,
  canManageInventory,
}: StoreSettingsProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const t = useTranslate();
  const [values, setValues] = useState<Record<string, string | boolean>>({});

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

  return (
    <SettingsScreen
      activeSection={section}
      title={sectionTitle(t, section)}
      storeName={storeName}
      storeCount={storeCount}
      organizationName={organizationName}
      storeDomain={storeDomain}
      hiddenSections={hiddenSections}
      // Closing returns to the admin behind the overlay, not to a blank page.
      onClose={() => router.push(`/store/${handle}`)}
      onNavigate={(next) => router.push(`/store/${handle}/settings/${next}`)}
    >
      {error ? (
        <Banner tone="critical" title={t('settings.saveFailed.title')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      {section === 'general' && profile ? (
        <StoreProfileSettings
          handle={handle}
          profile={profile}
          canManage={canManageSettings}
          defaultsExtra={(bySection.get(SHARED_DEFAULTS_GROUP) ?? []).map((field) => (
            <SettingField
              key={`${field.moduleId}.${field.key}`}
              field={field}
              value={valueOf(field)}
              resolved={resolved.get(field.key)}
              pending={pending}
              onChange={(value) => set(field.key, value)}
              onCommit={(value) => commit(field, value)}
              onReset={() => reset(field)}
            />
          ))}
        />
      ) : null}

      {section === 'locations' ? (
        <LocationSettings
          handle={handle}
          locations={locations}
          countries={countries}
          canManage={canManageInventory}
        />
      ) : null}

      {section === 'custom_data' ? (
        <CustomDataSettings handle={handle} definitionCount={definitionCount} />
      ) : null}

      {section === 'policies' ? (
        <PolicySettings handle={handle} policies={policies} canManage={canManageContent} />
      ) : null}

      {section === 'domains' ? (
        <DomainSettings handle={handle} domains={domains} platformHost={platformHost} />
      ) : null}

      {section === 'notifications' ? (
        <SettingsCard title={t('settings.section.notifications')}>
          {/**
            * What a merchant came here for, and what is actually here.
            *
            * The reference's Notifications is customer email — order
            * confirmations, shipping updates. This install has none of that and
            * has webhooks instead, which is a developer's surface wearing a
            * merchant's label. Saying so costs a sentence; not saying so costs
            * somebody twenty minutes looking for a template that is not there.
            */}
          <Text as="p" tone="subdued">
            Customer emails — order confirmations, shipping updates — are not part of this
            install yet. What is here is webhooks: the platform telling another system when
            something happens in this store.
          </Text>
        </SettingsCard>
      ) : null}

      {section === 'notifications' ? (
        <WebhookSettings
          handle={handle}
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

      {section === 'organization-account' ? (
        <StaffSettings staff={staff} overview={staffOverview} viewerId={viewerId} locale={locale} storeId={storeId} />
      ) : null}

      {section === 'organization-account' ? (
        <PartnerAccessSettings
          handle={handle}
          access={partnerAccess}
          grantable={grantable}
          canManage={canManagePartners}
        />
      ) : null}

      {bySection.size === 0 && !SECTIONS_WITH_THEIR_OWN_SCREEN.has(section) ? (
        <SettingsCard title={sectionTitle(t, section)}>
          <BlockStack gap="200">
            {/**
              * What this section is FOR, and that it is not built.
              *
              * Ten sections used to share one sentence about modules declaring
              * schemas — a developer's explanation of the architecture, shown to
              * a merchant who wanted to know whether they could charge tax. The
              * information architecture is the reference product's on purpose
              * (§8.2), so the honest thing is to say what will live here and
              * that it does not yet, per section.
              */}
            <Text as="p">{SECTION_PURPOSE[section] ?? 'This section is not part of this install yet.'}</Text>
            <Text as="p" tone="subdued" variant="bodySm">
              Not part of this install yet. Nothing on this screen is switched off — there is
              nothing behind it to switch.
            </Text>
          </BlockStack>
        </SettingsCard>
      ) : (
        [...bySection.entries()]
          // Already rendered inside the store's own defaults card above.
          .filter(([group]) => !(section === 'general' && profile && group === SHARED_DEFAULTS_GROUP))
          .map(([group, groupFields]) => (
          <SettingsCard key={group} title={group}>
            <BlockStack gap="300">
              {groupFields.map((field) => (
                <SettingField
                  key={`${field.moduleId}.${field.key}`}
                  field={field}
                  value={valueOf(field)}
                  resolved={resolved.get(field.key)}
                  pending={pending}
                  onChange={(value) => set(field.key, value)}
                  onCommit={(value) => commit(field, value)}
                  onReset={() => reset(field)}
                />
              ))}
            </BlockStack>
          </SettingsCard>
        ))
      )}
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
  onChange,
  onCommit,
  onReset,
}: {
  field: SettingDto;
  value: string | boolean;
  resolved: ResolvedSettingDto | undefined;
  pending: boolean;
  onChange(value: string | boolean): void;
  onCommit(value: string | boolean): void;
  onReset(): void;
}) {
  const t = useTranslate();
  const contributedBy =
    field.moduleId === 'core' ? undefined : `Contributed by the ${field.moduleId} module`;
  const source = resolved?.source ?? 'default';

  // A field with no resolved entry is not backed by the settings chain at all —
  // one of the core placeholders that still has nowhere to store a value.
  // Labelling it "the module default" would be a lie that reads as working.
  const managed = resolved !== undefined;

  const origin = managed ? (
    <InlineStack gap="200" blockAlign="center">
      <Badge tone={source === 'store' ? 'success' : undefined}>{t(SOURCE_NOTE[source])}</Badge>
      {source === 'store' ? (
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

  const help = field.description ?? contributedBy;

  if (field.kind === 'boolean') {
    return (
      <BlockStack gap="150">
        <Checkbox
          label={field.label}
          helpText={help}
          checked={Boolean(value)}
          disabled={pending || !managed}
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

  if (field.kind === 'select' && field.options) {
    return (
      <BlockStack gap="150">
        <Select
          label={field.label}
          helpText={help}
          options={[...field.options]}
          value={String(value)}
          disabled={pending || !managed}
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
    <BlockStack gap="150">
      <TextField
        label={field.label}
        helpText={help}
        autoComplete="off"
        type={field.kind === 'number' ? 'number' : 'text'}
        value={String(value)}
        disabled={pending || !managed}
        onChange={onChange}
        // Committed on blur rather than per keystroke: one write per edit, not
        // one per character.
        onBlur={() => managed && onCommit(value)}
      />
      {origin}
    </BlockStack>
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

