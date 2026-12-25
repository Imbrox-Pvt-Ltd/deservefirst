'use client';

/**
 * Web · components/AppVersions.tsx
 * An app's releases, and the draft being prepared.
 *
 * The screen's job is to make "released is frozen" obvious before somebody
 * relies on it being otherwise. A released version has no edit controls at all
 * — not disabled ones — because a disabled field invites the question "how do I
 * enable this" for something that must never be enabled.
 * Layer: web.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Badge, Banner, BlockStack, Button, Card, Checkbox, EmptyState, InlineStack, Page, Text, TextField, useLocale, useTranslate } from '@deservefirst/ui';

import { draftVersion, releaseVersion, updateVersion } from '../app/actions/versions';
import type { AppScopeDto, AppVersionDto } from '../lib/types';

export interface AppVersionsProps {
  /**
   * The app this is about.
   */
  readonly backUrl: string;
  readonly partnerId: string;
  readonly appId: string;
  readonly appName: string;
  readonly versions: readonly AppVersionDto[];
  readonly scopes: readonly AppScopeDto[];
}

export function AppVersions({
  backUrl,
  partnerId,
  appId,
  appName,
  versions,
  scopes,
}: AppVersionsProps) {
  const router = useRouter();
  const t = useTranslate();
  const locale = useLocale();
  const formatDate = (at: string) => new Date(at).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');

  const draft = versions.find((version) => version.status === 'draft');
  const released = versions.filter((version) => version.status === 'released');
  const live = released[0];

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      setName('');
      router.refresh();
    });

  const toggleScope = (key: string) => {
    if (!draft) return;
    const next = draft.scopes.includes(key)
      ? draft.scopes.filter((scope) => scope !== key)
      : [...draft.scopes, key];
    run(() => updateVersion(partnerId, appId, draft.id, { scopes: next }));
  };

  return (
    <Page fullWidth title={t('app.overview.versions')} backAction={{ content: appName, url: backUrl }}>
      <div className="dfd-column">
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.actionFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Banner tone="info" title={t('banner.apps.merchantsInstall')}>
          <Text as="p">
            {live ? t('app.versions.live', { name: live.name }) : t('app.versions.none')}
          </Text>
        </Banner>

        {draft ? (
          <Card>
            <BlockStack gap="400">
              <InlineStack gap="200" blockAlign="center">
                <Text as="h2" variant="headingMd">
                  {draft.name}
                </Text>
                <Badge tone="warning">{t('app.versions.draft')}</Badge>
              </InlineStack>

              <TextField
                label={t('app.version.notes')}
                value={draft.message ?? ''}
                onChange={(value) =>
                  run(() => updateVersion(partnerId, appId, draft.id, { message: value }))
                }
                autoComplete="off"
                multiline={2}
                helpText={t('app.version.notes.help')}
              />

              <TextField
                label={t('app.version.webhooks')}
                value={draft.webhookApiVersion}
                onChange={(value) =>
                  run(() =>
                    updateVersion(partnerId, appId, draft.id, { webhookApiVersion: value }),
                  )
                }
                autoComplete="off"
                helpText={t('app.version.webhooks.help')}
              />

              <BlockStack gap="200">
                <Text as="h3" variant="headingSm">
                  {t('app.versions.scopes')}
                </Text>
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('app.versions.scopes.count', { chosen: draft.scopes.length, all: scopes.length })}
                </Text>
                {scopes.map((scope) => (
                  <Checkbox
                    key={scope.key}
                    label={scope.restricted ? t('app.scope.needsApproval', { name: scope.label }) : scope.label}
                    helpText={scope.description}
                    checked={draft.scopes.includes(scope.key)}
                    disabled={pending}
                    onChange={() => toggleScope(scope.key)}
                  />
                ))}
              </BlockStack>

              <InlineStack>
                <Button
                  variant="primary"
                  disabled={pending}
                  onClick={() => run(() => releaseVersion(partnerId, draft.id))}
                >
                  {t('app.versions.release')}
                </Button>
              </InlineStack>
            </BlockStack>
          </Card>
        ) : (
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                {t('app.versions.start')}
              </Text>
              <Text as="p" tone="subdued">
                {live ? t('app.versions.start.from', { name: live.name }) : t('app.versions.start.first')}
              </Text>
              <TextField
                label={t('app.version.name')}
                value={name}
                onChange={setName}
                autoComplete="off"
                placeholder="1.1.0"
              />
              <InlineStack>
                <Button
                  disabled={pending || !name.trim()}
                  onClick={() => run(() => draftVersion(partnerId, appId, { name: name.trim() }))}
                >
                  {t('app.versions.create')}
                </Button>
              </InlineStack>
            </BlockStack>
          </Card>
        )}

        <BlockStack gap="200">
          <Text as="h2" variant="headingSm" tone="subdued">{t('app.versions.released')}</Text>
          <Card padding="0">
            {released.length === 0 ? (
              <EmptyState heading={t('app.versions.released.none')} description={t('app.versions.none')} />
            ) : (
              <div className="dfd-rows">
                {released.map((version) => (
                  <div className="dfd-row" key={version.id}>
                    <div>
                      <InlineStack gap="200" blockAlign="center">
                        <code>{version.name}</code>
                        {version.id === live?.id ? <Badge tone="success">{t('app.versions.current')}</Badge> : null}
                      </InlineStack>
                      <Text as="p" tone="subdued" variant="bodySm">
                        {version.scopes.join(', ') || t('app.versions.scopes.none')}
                      </Text>
                      {version.message ? <Text as="p" tone="subdued" variant="bodySm">{version.message}</Text> : null}
                    </div>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {version.releasedAt ? formatDate(version.releasedAt) : ''}
                    </Text>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </BlockStack>
      </BlockStack>
      </div>
    </Page>
  );
}
