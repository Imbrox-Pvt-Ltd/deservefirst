'use client';

/**
 * Web · components/LanguageSettings.tsx
 * The languages a store is published in, and which of them is the default.
 *
 * A language is on the list or it is not: adding one publishes it, removing it
 * takes its addresses away and keeps the translations. The default cannot be
 * removed, because a storefront needs one language it can always show.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Badge, Banner, Button, Modal, Select, SettingsCard, SettingsRow, SettingsRows, Text, useTranslate,
} from '@deservefirst/ui';

import { saveStoreIdentity, type StoreIdentityPatch } from '../app/actions/store-identity';
import type { StaffResult } from '../app/actions/staff';
import type { StoreProfileDto } from '../lib/types';
import { useFormWork } from './platform/use-form-work';

type Asking = { readonly kind: 'add' } | { readonly kind: 'remove' | 'default'; readonly locale: string };

export function LanguageSettings({ handle, profile, canManage }: {
  readonly handle: string;
  readonly profile: StoreProfileDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const [stored, setStored] = useState({ locales: profile.locales, defaultLocale: profile.defaultLocale });
  const [asking, setAsking] = useState<Asking | null>(null);
  const [adding, setAdding] = useState('');
  const [refused, setRefused] = useState<StaffResult | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, run] = useFormWork((error) => setRefused({ ok: false, error }));

  const { locales, defaultLocale } = stored;
  const nameOf = (locale: string) =>
    profile.choices.locales.find((choice) => choice.value === locale)?.label ?? locale;
  const listed = [defaultLocale, ...locales.filter((locale) => locale !== defaultLocale)];
  const left = profile.choices.locales.filter(({ value }) => !listed.includes(value));

  const save = (patch: StoreIdentityPatch, said: string) =>
    run(async () => {
      setRefused(null);
      setDone(null);
      const result = await saveStoreIdentity(handle, patch);
      if (!result.ok || !result.data) {
        setRefused(result);
        return;
      }
      setStored({ locales: result.data.locales, defaultLocale: result.data.defaultLocale });
      setAsking(null);
      setDone(said);
    });

  const ask = (next: Asking) => {
    setRefused(null);
    setAdding(left[0]?.value ?? '');
    setAsking(next);
  };
  const problem = refused?.error ? (
    <div role="alert">
      <Banner tone="critical" title={t('settings.general.saveFailed')}>{t(refused.error, refused.params)}</Banner>
    </div>
  ) : null;
  const about = asking && asking.kind !== 'add' ? asking.locale : '';

  return (
    <>
      {asking ? null : problem}
      {done ? <Banner tone="success" onDismiss={() => setDone(null)}>{done}</Banner> : null}
      <SettingsCard
        title={t('settings.general.languages')}
        description={t('settings.general.languages.help')}
        actions={
          canManage && left.length > 0 ? (
            <Button disabled={pending} onClick={() => ask({ kind: 'add' })}>{t('languages.add')}</Button>
          ) : undefined
        }
      >
        <SettingsRows>
          {listed.map((locale) => (
            <SettingsRow
              key={locale}
              name={nameOf(locale)}
              line={locale}
              end={
                <>
                  <Badge tone={locale === defaultLocale ? undefined : 'success'}>
                    {t(locale === defaultLocale ? 'languages.default' : 'languages.published')}
                  </Badge>
                  {canManage && locale !== defaultLocale ? (
                    <>
                      <Button
                        size="slim"
                        disabled={pending}
                        accessibilityLabel={t('staff.actionFor', { action: t('languages.makeDefault'), name: nameOf(locale) })}
                        onClick={() => ask({ kind: 'default', locale })}
                      >
                        {t('languages.makeDefault')}
                      </Button>
                      <Button
                        size="slim"
                        disabled={pending}
                        accessibilityLabel={t('staff.actionFor', { action: t('languages.remove'), name: nameOf(locale) })}
                        onClick={() => ask({ kind: 'remove', locale })}
                      >
                        {t('languages.remove')}
                      </Button>
                    </>
                  ) : null}
                </>
              }
            />
          ))}
        </SettingsRows>
      </SettingsCard>

      <Modal
        open={asking?.kind === 'add'}
        title={t('languages.add')}
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t('languages.add.do'),
          loading: pending,
          disabled: pending || adding === '',
          onAction: () => save({ locales: [...listed, adding] }, t('languages.added', { name: nameOf(adding) })),
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        {problem}
        <Select
          label={t('languages.choose')}
          options={left}
          value={adding}
          disabled={pending}
          helpText={t('languages.add.help')}
          onChange={setAdding}
        />
      </Modal>
      <Modal
        open={asking?.kind === 'remove'}
        destructive
        title={t('languages.remove.title', { name: nameOf(about) })}
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t('languages.remove'),
          loading: pending,
          disabled: pending,
          onAction: () =>
            save({ locales: listed.filter((locale) => locale !== about) }, t('languages.removed', { name: nameOf(about) })),
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        {problem}
        <Text as="p">{t('languages.remove.body')}</Text>
      </Modal>
      <Modal
        open={asking?.kind === 'default'}
        title={t('languages.makeDefault.title', { name: nameOf(about) })}
        onClose={() => setAsking(null)}
        primaryAction={{
          content: t('languages.makeDefault'),
          loading: pending,
          disabled: pending,
          // The former default stays published: nobody asked to take it away.
          onAction: () => save({ defaultLocale: about, locales: listed }, t('languages.madeDefault', { name: nameOf(about) })),
        }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setAsking(null) }}
      >
        {problem}
        <Text as="p">{t('languages.makeDefault.body')}</Text>
      </Modal>
    </>
  );
}
