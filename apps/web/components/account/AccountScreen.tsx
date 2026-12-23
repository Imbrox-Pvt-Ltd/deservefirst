'use client';

/**
 * Web · components/account/AccountScreen.tsx
 * Changing one's own name, and the language of the admin.
 *
 * The language is applied by refreshing: the root reads it from the account, so
 * every screen, this one included, comes back in the language just chosen.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  Banner,
  BlockStack,
  Button,
  Card,
  InlineGrid,
  Link,
  Page,
  Select,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { saveAccount, type AccountResult } from '../../app/actions/account';

export interface AccountDto {
  readonly email: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly locale: string;
  /** The languages the admin is written in. */
  readonly locales: readonly string[];
}

/** « Français », not "French": somebody looking for their language reads it in it. */
const ownNameOf = (locale: string): string => {
  const language = locale.split('-')[0]!;
  const name = new Intl.DisplayNames([locale], { type: 'language' }).of(language) ?? locale;
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
};

export function AccountScreen({
  account,
  back,
}: {
  readonly account: AccountDto;
  /** The store they came from. Null outside any store. */
  readonly back: { readonly name: string; readonly url: string } | null;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [firstName, setFirstName] = useState(account.firstName ?? '');
  const [lastName, setLastName] = useState(account.lastName ?? '');
  // An account may hold `fr` or `fr-CA`; the choice is of a language.
  const current =
    account.locales.find((locale) => locale.split('-')[0] === account.locale.split('-')[0]) ??
    account.locales[0]!;
  const [locale, setLocale] = useState(current);
  const [saved, setSaved] = useState<'account.name.saved' | 'account.language.saved' | null>(null);
  const [refused, setRefused] = useState<AccountResult | null>(null);
  const [pending, startTransition] = useTransition();

  const save = (patch: Parameters<typeof saveAccount>[0], done: typeof saved) =>
    startTransition(async () => {
      setSaved(null);
      const result = await saveAccount(patch);
      setRefused(result.ok ? null : result);
      if (!result.ok) return;
      setSaved(done);
      router.refresh();
    });

  const unchanged =
    firstName.trim() === (account.firstName ?? '') && lastName.trim() === (account.lastName ?? '');

  return (
    <Page
      title={t('account.title')}
      subtitle={account.email}
      narrowWidth
      backAction={back ? { content: back.name, url: back.url } : { content: t('chrome.allStores'), url: '/' }}
    >
      <BlockStack gap="400">
        {refused?.error ? <Banner tone="critical">{t(refused.error, refused.params)}</Banner> : null}
        {saved ? <Banner tone="success">{t(saved)}</Banner> : null}

        <Card>
          <BlockStack form gap="300">
            <Text as="h2" variant="headingSm">
              {t('account.name.title')}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              {t('account.name.help')}
            </Text>
            <InlineGrid columns={2} gap="300">
              <TextField
                label={t('auth.field.firstName')}
                value={firstName}
                autoComplete="given-name"
                disabled={pending}
                onChange={setFirstName}
              />
              <TextField
                label={t('auth.field.lastName')}
                value={lastName}
                autoComplete="family-name"
                disabled={pending}
                onChange={setLastName}
              />
            </InlineGrid>
            <div>
              <Button
                submit
                variant="primary"
                loading={pending}
                disabled={unchanged || firstName.trim() === ''}
                onClick={() => save({ firstName, lastName }, 'account.name.saved')}
              >
                {t('account.name.save')}
              </Button>
            </div>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Select
              label={t('account.language')}
              options={account.locales.map((value) => ({ value, label: ownNameOf(value) }))}
              value={locale}
              disabled={pending}
              helpText={t('account.language.help')}
              onChange={(next) => {
                setLocale(next);
                save({ locale: next }, 'account.language.saved');
              }}
            />
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingSm">
              {t('page.security')}
            </Text>
            <Link url="/account/security">{t('page.security.sub')}</Link>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
