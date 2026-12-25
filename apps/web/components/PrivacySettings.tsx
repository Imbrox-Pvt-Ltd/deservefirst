'use client';

/**
 * Web · components/PrivacySettings.tsx
 * Customer privacy: the cookie banner, the page for opting out of data sharing,
 * and where the privacy policy is written.
 *
 * The screens say what the site does and never that it satisfies a law: which
 * rules apply to a store is not something this product can know.
 * Layer: web.
 */

import { settingsPaths } from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Checkbox, Select, SettingsCard, SettingsRow, SettingsRows, Text, TextField, toast, useLocale, useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { savePrivacy } from '../app/actions/visitor-privacy';
import { countryName } from '../lib/countries';
import type { BannerDto, OptOutDto, PrivacyDto } from '../lib/visitor-settings';
import { Choices } from './Choices';
import { SaveFrame, type Refusal } from './content/SaveFrame';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

const EVERYWHERE = '*';
const TITLE_MAX = 80;
const TEXT_MAX = 600;
const OPT_OUT_MAX = 4000;

export function PrivacySettings({ handle, privacy, policyWritten, onGo }: {
  readonly handle: string;
  readonly privacy: PrivacyDto;
  /** Null when this person has no way to the policies. */
  readonly policyWritten: boolean | null;
  onGo?(href: string): void;
}) {
  const t = useTranslate();
  const state = (on: boolean) => (on ? <Badge tone="success">{t('privacy.on')}</Badge> : <Badge>{t('privacy.off')}</Badge>);
  const where = ({ on, regions }: BannerDto | OptOutDto) =>
    !on ? t('privacy.line.off')
      : regions.includes(EVERYWHERE) ? t('privacy.line.everywhere')
        : t(regions.length === 1 ? 'privacy.line.region' : 'privacy.line.regions', { count: regions.length });
  return (
    <>
      <SettingsCard title={t('privacy.settings')}>
        <SettingsRows>
          {policyWritten === null ? null : (
            <SettingsRow
              icon="policies"
              href={settingsPaths.policy(handle, 'privacy')}
              onGo={onGo}
              name={t('policy.kind.privacy')}
              line={t(policyWritten ? 'privacy.policy.written' : 'privacy.policy.unwritten')}
              end={policyWritten
                ? <Badge tone="success">{t('settings.policies.published')}</Badge>
                : <Badge>{t('settings.policies.unwritten')}</Badge>}
            />
          )}
          <SettingsRow
            icon="customer-events"
            href={settingsPaths.consentBanner(handle)}
            onGo={onGo}
            name={t('privacy.banner.title')}
            line={where(privacy.banner)}
            end={state(privacy.banner.on)}
          />
          <SettingsRow
            icon="privacy"
            href={settingsPaths.dataSharingOptOut(handle)}
            onGo={onGo}
            name={t('privacy.optOut.title')}
            line={where(privacy.optOut)}
            end={state(privacy.optOut.on)}
          />
        </SettingsRows>
      </SettingsCard>
      <Text as="p" tone="subdued" variant="bodySm">{t('privacy.yours')}</Text>
    </>
  );
}

/** One part of the settings as a form: what is typed over what is saved. */
function usePart<T extends BannerDto | OptOutDto>(saved: T, version: number, save: (part: T, version: number) => ReturnType<typeof savePrivacy>, partOf: (all: Omit<PrivacyDto, 'known'>) => T) {
  const t = useTranslate();
  const router = useRouter();
  const [base, setBase] = useState({ part: saved, version });
  const [draft, setDraft] = useState(saved);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, run] = useFormWork((error) => setRefusal({ error }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(base.part);
  useUnsavedChanges(dirty);
  return {
    draft,
    refusal,
    pending,
    set: (change: Partial<T>) => setDraft((was) => ({ ...was, ...change })),
    frame: (children: ReactNode) => (
      <SaveFrame
        dirty={dirty}
        saving={pending}
        refusal={refusal}
        onSave={() =>
          run(async () => {
            setRefusal(null);
            const result = await save(draft, base.version);
            if (!result.ok || !result.data) return setRefusal(result);
            const part = partOf(result.data);
            setBase({ part, version: result.data.version });
            setDraft(part);
            toast(t('state.saved'));
            router.refresh();
          })
        }
        onDiscard={() => { setDraft(base.part); setRefusal(null); }}
        onReload={() => window.location.reload()}
      >
        {children}
      </SaveFrame>
    ),
  };
}

export function BannerSettings({ handle, privacy, canManage }: {
  readonly handle: string;
  readonly privacy: PrivacyDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const form = usePart(privacy.banner, privacy.version, (banner, version) => savePrivacy(handle, { banner }, version), (all) => all.banner);
  const { draft, set } = form;
  const locked = !canManage || form.pending;
  return form.frame(
    <BlockStack gap="600">
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
      <SettingsCard>
        <Checkbox label={t('privacy.banner.on')} helpText={t('privacy.banner.on.help')} checked={draft.on} disabled={locked} onChange={(on) => set({ on })} />
      </SettingsCard>
      <Regions
        help={t('privacy.banner.regions.help')}
        known={privacy.known}
        chosen={draft.regions}
        disabled={locked}
        error={form.refusal?.field === 'regions' ? t('privacy.error.regions') : undefined}
        onChange={(regions) => set({ regions })}
      />
      <SettingsCard title={t('privacy.words')} description={t('privacy.words.help')}>
        <TextField
          label={t('privacy.banner.heading')}
          value={draft.title ?? ''}
          maxLength={TITLE_MAX}
          showCount
          autoComplete="off"
          disabled={locked}
          onChange={(title) => set({ title: title === '' ? null : title })}
        />
        <TextField
          label={t('privacy.banner.message')}
          value={draft.text ?? ''}
          maxLength={TEXT_MAX}
          multiline={4}
          autoComplete="off"
          disabled={locked}
          helpText={t('preferences.count', { used: (draft.text ?? '').length, max: TEXT_MAX })}
          onChange={(text) => set({ text: text === '' ? null : text })}
        />
      </SettingsCard>
      <SettingsCard title={t('privacy.look')}>
        <Select
          label={t('privacy.position')}
          value={draft.position}
          disabled={locked}
          options={(['bottom', 'bottom-left', 'bottom-right'] as const).map((value) => ({ value, label: t(`privacy.position.${value}`) }))}
          onChange={(position) => set({ position: position as BannerDto['position'] })}
        />
        <Select
          label={t('privacy.scheme')}
          value={draft.scheme}
          disabled={locked}
          options={(['light', 'dark'] as const).map((value) => ({ value, label: t(`privacy.scheme.${value}`) }))}
          onChange={(scheme) => set({ scheme: scheme as BannerDto['scheme'] })}
        />
      </SettingsCard>
      <SettingsCard title={t('privacy.waits')}>
        <Text as="p">{t('privacy.waits.body')}</Text>
        <Text as="p">{t('privacy.waits.not')}</Text>
        <Text as="p" tone="subdued" variant="bodySm">{t('privacy.waits.theme')}</Text>
      </SettingsCard>
    </BlockStack>,
  );
}

export function OptOutSettings({ handle, privacy, canManage }: {
  readonly handle: string;
  readonly privacy: PrivacyDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const form = usePart(privacy.optOut, privacy.version, (optOut, version) => savePrivacy(handle, { optOut }, version), (all) => all.optOut);
  const { draft, set } = form;
  const locked = !canManage || form.pending;
  return form.frame(
    <BlockStack gap="600">
      {canManage ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
      <SettingsCard>
        <Checkbox label={t('privacy.optOut.on')} helpText={t('privacy.optOut.on.help')} checked={draft.on} disabled={locked} onChange={(on) => set({ on })} />
        <Text as="p" tone="subdued" variant="bodySm">{t('privacy.optOut.address', { path: '/pages/data-sharing-opt-out' })}</Text>
      </SettingsCard>
      <Regions
        help={t('privacy.optOut.regions.help')}
        known={privacy.known}
        chosen={draft.regions}
        disabled={locked}
        error={form.refusal?.field === 'regions' ? t('privacy.error.regions') : undefined}
        onChange={(regions) => set({ regions })}
      />
      <SettingsCard title={t('privacy.words')} description={t('privacy.words.help')}>
        <TextField
          label={t('privacy.optOut.text')}
          value={draft.text ?? ''}
          maxLength={OPT_OUT_MAX}
          multiline={8}
          autoComplete="off"
          disabled={locked}
          onChange={(text) => set({ text: text === '' ? null : text })}
        />
      </SettingsCard>
      <SettingsCard title={t('privacy.optOut.does')}>
        <Text as="p">{t('privacy.optOut.does.body')}</Text>
      </SettingsCard>
    </BlockStack>,
  );
}

function Regions({ help, known, chosen, disabled, error, onChange }: {
  readonly help: string;
  readonly known: readonly string[];
  readonly chosen: readonly string[];
  readonly disabled: boolean;
  readonly error?: string;
  onChange(regions: readonly string[]): void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const everywhere = chosen.includes(EVERYWHERE);
  /** What was ticked before "everywhere", so that looking at it loses nothing. */
  const [some, setSome] = useState<readonly string[]>(everywhere ? [] : chosen);
  const pick = (regions: readonly string[]) => {
    setSome(regions);
    onChange(regions);
  };
  return (
    <SettingsCard title={t('privacy.regions')} description={help}>
      <Choices
        legend={t('privacy.regions.where')}
        name="regions"
        value={everywhere ? 'all' : 'some'}
        disabled={disabled}
        error={error}
        options={[
          { value: 'some', label: t('privacy.regions.some') },
          { value: 'all', label: t('privacy.regions.all') },
        ]}
        onChange={(value) => onChange(value === 'all' ? [EVERYWHERE] : some)}
      />
      {everywhere ? null : (
        <div role="group" aria-label={t('privacy.regions.some')} style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          {known.map((region) => (
            <Checkbox
              key={region}
              label={region === 'EEA' ? t('privacy.region.eea') : countryName(region, locale)}
              checked={chosen.includes(region)}
              disabled={disabled}
              // In the order they are listed, so ticking one back on is no change.
              onChange={(on) => pick(known.filter((one) => (one === region ? on : chosen.includes(one))))}
            />
          ))}
        </div>
      )}
      <Text as="p" tone="subdued" variant="bodySm">{t('privacy.regions.how')}</Text>
    </SettingsCard>
  );
}
