'use client';

/**
 * Web · components/settings-pages/BusinessDetails.tsx
 * One company the organization trades as: its name, country, kind and tax
 * registration, and whether it is still in use.
 *
 * The tax number is never served, so the field starts empty and says whether
 * there is one. Layer: web.
 */

import { Banner, Button, Select, SettingsCard, Text, TextField, toast, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { archiveBusinessEntity, saveBusinessEntity } from '../../app/actions/settings-pages';
import { attempt } from '../../lib/content-attempt';
import type { SettingsPage } from '../../lib/settings-pages';
import type { OrganizationEntityDto, OrganizationProfileDto } from '../OrganizationDetails';
import { SaveFrame, useRefusalText } from '../content/SaveFrame';
import { changed, useSettingsForm } from './use-settings-form';

type Page = Extract<SettingsPage, { kind: 'business' }>;
/** `taxRegistrationId`: null takes it away, empty leaves it as it is. */
interface Form {
  readonly name: string;
  readonly countryCode: string;
  readonly companyType: string;
  readonly taxRegistrationId: string | null;
}
const LONGEST = 255;

const formOf = (entity: OrganizationEntityDto): Form => ({
  name: entity.name, countryCode: entity.countryCode, companyType: entity.companyType ?? '', taxRegistrationId: '',
});

export function BusinessDetails({ page }: { readonly page: Page }) {
  const t = useTranslate();
  const { entity, countries, mayChange, stores } = page;
  const { form, set, errorFor, frame, save } = useSettingsForm<Form, OrganizationProfileDto>({
    given: formOf(entity),
    send: (typed, saved) => {
      const { taxRegistrationId: tax, ...rest } = changed({ ...typed }, { ...saved });
      return saveBusinessEntity(entity.id, { ...rest, ...(tax === undefined || tax === '' ? {} : { taxRegistrationId: tax }) });
    },
    formOf: (organization, typed) => formOf(organization.entities.find(({ id }) => id === entity.id) ?? { ...entity, ...typed }),
  });
  const locked = !mayChange || frame.saving;
  const removing = form.taxRegistrationId === null;
  const taxHelp = removing ? 'settings.business.tax.removing'
    : entity.hasTaxRegistrationId ? 'settings.business.tax.onFile' : 'settings.business.tax.none';

  return (
    <SaveFrame {...frame}>
      {mayChange ? null : <Banner tone="info">{t('settings.general.readOnly')}</Banner>}
      <form
        noValidate
        style={{ display: 'grid', gap: 'inherit' }}
        onSubmit={(event) => { event.preventDefault(); save(); }}
      >
        <SettingsCard title={t('settings.business.about')}>
          <TextField
            label={t('organization.entities.name')}
            value={form.name}
            maxLength={LONGEST}
            autoComplete="off"
            disabled={locked}
            onChange={(name) => set({ name })}
            error={errorFor('name')}
          />
          <Select
            label={t('organization.entities.country')}
            // A company may be in a country this install no longer offers.
            options={[
              ...(countries.some(({ value }) => value === entity.countryCode)
                ? [] : [{ value: entity.countryCode, label: entity.countryName ?? entity.countryCode }]),
              ...countries,
            ]}
            value={form.countryCode}
            disabled={locked}
            onChange={(countryCode) => set({ countryCode })}
            error={errorFor('countryCode')}
          />
          <TextField
            label={t('organization.entities.type')}
            helpText={t('organization.entities.type.help')}
            value={form.companyType}
            maxLength={LONGEST}
            autoComplete="off"
            disabled={locked}
            onChange={(companyType) => set({ companyType })}
            error={errorFor('companyType')}
          />
          <TextField
            label={t('organization.entities.tax')}
            helpText={t(taxHelp)}
            value={form.taxRegistrationId ?? ''}
            maxLength={LONGEST}
            autoComplete="off"
            disabled={locked}
            onChange={(taxRegistrationId) => set({ taxRegistrationId })}
            error={errorFor('taxRegistrationId')}
          />
          {mayChange && entity.hasTaxRegistrationId ? (
            <div>
              <Button variant="plain" disabled={locked} onClick={() => set({ taxRegistrationId: removing ? '' : null })}>
                {t(removing ? 'settings.business.tax.keep' : 'settings.business.tax.remove')}
              </Button>
            </div>
          ) : null}
          <button type="submit" hidden />
        </SettingsCard>
      </form>
      {mayChange && stores.length > 0 && !entity.archivedAt ? (
        <Text as="p" tone="subdued">{t('settings.business.inUse')}</Text>
      ) : null}
    </SaveFrame>
  );
}

export function ArchiveBusiness({ entity, used }: {
  readonly entity: OrganizationEntityDto;
  /** A store trades as it, and would go on doing so. */
  readonly used: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<string | null>(null);
  const archived = entity.archivedAt !== null;
  return (
    <>
      <Button
        loading={pending}
        disabled={pending || (used && !archived)}
        onClick={() =>
          startTransition(async () => {
            const result = await attempt(() => archiveBusinessEntity(entity.id, !archived));
            setRefusal(result.ok ? null : refusalText(result));
            if (result.ok) toast(t('state.saved'));
            router.refresh();
          })}
      >
        {t(archived ? 'organization.entities.restore' : 'organization.entities.archive')}
      </Button>
      <span role="alert">{refusal ? <Text as="span" tone="critical" variant="bodySm">{refusal}</Text> : null}</span>
    </>
  );
}
