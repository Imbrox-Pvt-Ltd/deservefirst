'use client';

/**
 * Web · components/developer/AppVersionForm.tsx
 * Writing a version of an app: new, or a draft from before.
 *
 * Releasing is a question of its own, because it cannot be taken back: from
 * then on it is what merchants agree to, and it is never changed.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Button, Card, InlineStack, Modal, Page, Select, Text, TextField, toast, useTranslate,
} from '@deservefirst/ui';

import { releaseAppVersion, saveVersion } from '../../app/actions/developer';
import { attempt } from '../../lib/content-attempt';
import type { AppDetailDto, AppScopeDto, AppVersionDetailDto } from '../../lib/types';
import { useUnsavedChanges } from '../platform/UnsavedGuard';
import { useFormWork } from '../platform/use-form-work';
import { ScopePicker } from './ScopePicker';

const listed = (text: string) => [...new Set(text.split(/[\s,]+/).filter(Boolean))];

/** What the form starts from: the draft, else the last release, else the app. */
function startOf(app: AppDetailDto, draft: AppVersionDetailDto | null) {
  const from = draft ?? app.versions.find(({ current }) => current) ?? null;
  return {
    appName: draft?.appName ?? app.name,
    name: draft?.name ?? '',
    message: draft?.message ?? '',
    scopes: (from?.scopes ?? app.requestedScopes).join(', '),
    webhookApiVersion: from?.webhookApiVersion ?? app.webhookApiVersions[0] ?? '',
    appUrl: (from ? from.appUrl : app.appUrl) ?? '',
    redirectUris: (from?.redirectUris ?? app.redirectUris).join('\n'),
  };
}
type Words = ReturnType<typeof startOf>;

const FIELDS = ['name', 'versionName', 'scopes', 'webhookApiVersion', 'appUrl', 'redirectUris'];

export function AppVersionForm({ orgId, app, draft, scopes }: {
  readonly orgId: string;
  readonly app: AppDetailDto;
  readonly draft: AppVersionDetailDto | null;
  readonly scopes: readonly AppScopeDto[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const [saved, setSaved] = useState<Words>(() => startOf(app, draft));
  const [words, setWords] = useState(saved);
  // Kept when releasing fails, so that trying again does not make a second draft.
  const [id, setId] = useState(draft?.id ?? null);
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [pending, work] = useFormWork((text) => setError({ text }));
  const dirty = JSON.stringify(words) !== JSON.stringify(saved);
  useUnsavedChanges(dirty && !pending);

  const live = app.versions.find(({ current }) => current);
  const put = (change: Partial<Words>) => setWords({ ...words, ...change });
  const at = (field: string) => (error?.field === field ? error.text : undefined);

  const save = (release: boolean) =>
    work(async () => {
      setError(null);
      const kept = await attempt(
        () => saveVersion(orgId, app.id, id, {
          ...words,
          scopes: listed(words.scopes),
          redirectUris: listed(words.redirectUris),
          appUrl: words.appUrl.trim() || null,
        }),
        id === null,
      );
      const versionId = kept.data?.id;
      const refused = !kept.ok || !versionId ? kept : null;
      if (!refused) {
        setId(versionId!);
        setSaved(words);
      }
      const result = refused ?? (release ? await attempt(() => releaseAppVersion(orgId, app.id, versionId!)) : kept);
      setReleasing(false);
      if (!result.ok) {
        setError({
          field: FIELDS.includes(result.field ?? '') ? result.field : undefined,
          text: t(result.reason ?? 'state.actionFailed', result.params),
        });
        return;
      }
      toast(t(release ? 'app.version.released' : 'app.version.saved'));
      router.push(developerPaths.appVersion(orgId, app.id, versionId!));
      router.refresh();
    });

  return (
    <Page
      fullWidth
      title={draft ? draft.name : t('app.versions.new')}
      titleMetadata={draft ? <Badge tone="warning">{t('app.versions.draft')}</Badge> : undefined}
      backAction={{
        content: t('app.overview.versions'),
        url: developerPaths.appVersions(orgId, app.id),
        above: { content: app.name, url: developerPaths.app(orgId, app.id) },
      }}
      secondaryActions={[{ content: t('app.version.save'), disabled: pending || (id !== null && !dirty), onAction: () => save(false) }]}
      primaryAction={{ content: t('app.version.release'), loading: pending, onAction: () => setReleasing(true) }}
    >
      <form
        className="dfd-column"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save(false);
        }}
      >
        <BlockStack gap="400">
          {error && !error.field ? <Banner tone="critical">{error.text}</Banner> : null}
          {draft ? null : (
            <Banner tone="info">
              {live ? t('app.versions.from', { name: live.name }) : t('app.versions.start.first')}
            </Banner>
          )}

          <Card>
            <BlockStack gap="400">
              <BlockStack gap="100">
                <Text as="h2" variant="headingSm">{t('app.version.details')}</Text>
                <Text as="p" tone="subdued">{t('app.version.details.body')}</Text>
              </BlockStack>
              <TextField label={t('app.version.appName')} value={words.appName} onChange={(appName) => put({ appName })} autoComplete="off" maxLength={255} error={at('name')} />
              <TextField label={t('app.version.name.optional')} value={words.name} onChange={(name) => put({ name })} autoComplete="off" maxLength={100} error={at('versionName')} />
              <TextField label={t('app.version.notes')} value={words.message} onChange={(message) => put({ message })} autoComplete="off" multiline={2} helpText={t('app.version.notes.help')} />
            </BlockStack>
          </Card>

          <Card>
            <BlockStack gap="400">
              <BlockStack gap="100">
                <Text as="h2" variant="headingSm">{t('app.versions.scopes')}</Text>
                <Text as="p" tone="subdued">{t('app.version.access.body')}</Text>
              </BlockStack>
              <BlockStack gap="100">
                <TextField label={t('app.version.scopes')} value={words.scopes} onChange={(value) => put({ scopes: value })} autoComplete="off" multiline={3} monospaced helpText={t('app.version.scopes.help')} error={at('scopes')} />
                <InlineStack>
                  <Button onClick={() => setPicking(true)}>{t('app.version.scopes.pick')}</Button>
                </InlineStack>
              </BlockStack>
              <Select
                label={t('app.version.webhooks')}
                value={words.webhookApiVersion}
                onChange={(webhookApiVersion) => put({ webhookApiVersion })}
                options={app.webhookApiVersions.map((value) => ({ value, label: value }))}
                helpText={t('app.version.webhooks.help')}
                error={at('webhookApiVersion')}
              />
            </BlockStack>
          </Card>

          <Card>
            <BlockStack gap="400">
              <BlockStack gap="100">
                <Text as="h2" variant="headingSm">{t('app.version.urls')}</Text>
                <Text as="p" tone="subdued">{t('app.version.urls.body')}</Text>
              </BlockStack>
              <TextField label={t('app.version.appUrl')} type="url" value={words.appUrl} onChange={(appUrl) => put({ appUrl })} autoComplete="off" placeholder="https://" error={at('appUrl')} />
              <TextField label={t('app.version.redirects')} value={words.redirectUris} onChange={(redirectUris) => put({ redirectUris })} autoComplete="off" multiline={3} monospaced helpText={t('app.version.redirects.help')} error={at('redirectUris')} />
            </BlockStack>
          </Card>
          {/* The page's own buttons stand outside: this is what Enter presses. */}
          <button type="submit" hidden />
        </BlockStack>
      </form>

      {picking ? (
        <ScopePicker
          scopes={scopes}
          chosen={listed(words.scopes)}
          onClose={() => setPicking(false)}
          onChoose={(keys) => {
            put({ scopes: keys.join(', ') });
            setPicking(false);
          }}
        />
      ) : null}

      <Modal
        open={releasing}
        title={t('app.version.release.title')}
        onClose={() => { if (!pending) setReleasing(false); }}
        secondaryAction={{ content: t('partnerStores.dev.cancel'), disabled: pending, onAction: () => setReleasing(false) }}
        primaryAction={{ content: t('app.version.release'), loading: pending, onAction: () => save(true) }}
      >
        <Text as="p">{t('app.version.release.body')}</Text>
      </Modal>
    </Page>
  );
}
