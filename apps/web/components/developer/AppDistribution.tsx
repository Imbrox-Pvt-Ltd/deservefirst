'use client';

/**
 * Web · components/developer/AppDistribution.tsx
 * How merchants get an app. Chosen once, because links are handed out and
 * merchants are told; after that this page carries the choice out.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Button, Card, Icon, InlineStack, Page, Text, toast, useTranslate } from '@deservefirst/ui';

import { chooseDistribution, publishApp } from '../../app/actions/developer';
import type { ContentResult } from '../../lib/content-admin';
import { attempt } from '../../lib/content-attempt';
import { canBeInstalled } from '../../lib/install-link';
import type { AppDetailDto } from '../../lib/types';
import { useFormWork } from '../platform/use-form-work';
import { InstallLink } from './InstallLink';

const METHODS = ['custom', 'public'] as const;
const POINTS = [1, 2, 3] as const;

export function AppDistribution({ orgId, app, canManage }: {
  readonly orgId: string;
  readonly app: AppDetailDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [method, setMethod] = useState<'custom' | 'public' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useFormWork(setError);

  const run = (action: () => Promise<ContentResult<unknown>>, said: string) =>
    work(async () => {
      setError(null);
      const result = await attempt(action);
      if (!result.ok) {
        setError(t(result.reason ?? 'state.actionFailed', result.params));
        return;
      }
      toast(t(said));
      router.refresh();
    });

  return (
    <Page
      fullWidth
      title={t('app.distribution.title')}
      backAction={{ content: app.name, url: developerPaths.app(orgId, app.id) }}
    >
      <div className="dfd-column">
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          {app.status === 'suspended' ? (
            <Banner tone="critical" title={t('app.suspended')}>{app.suspendedReason ?? t('app.suspended.body')}</Banner>
          ) : null}

          {app.distributionChosen ? (
            <>
              <Card>
                <BlockStack gap="300">
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="h2" variant="headingMd">{t(`app.distribution.${app.distribution}`)}</Text>
                    <Badge tone={app.status === 'published' ? 'success' : undefined}>{t(`apps.status.${app.status}`)}</Badge>
                  </InlineStack>
                  <Text as="p" tone="subdued">{t(`app.distribution.${app.distribution}.body`)}</Text>
                  {app.distribution === 'public' && app.status === 'draft' ? (
                    <>
                      <Text as="p">{t('app.distribution.publish.body')}</Text>
                      {canManage ? (
                        <InlineStack>
                          <Button variant="primary" loading={pending} onClick={() => run(() => publishApp(orgId, app.id, app.version), 'app.distribution.published')}>
                            {t('partnerApps.publish')}
                          </Button>
                        </InlineStack>
                      ) : null}
                    </>
                  ) : null}
                </BlockStack>
              </Card>
              {canBeInstalled(app) ? (
                <Card>
                  <BlockStack gap="300">
                    <BlockStack gap="100">
                      <Text as="h2" variant="headingSm">{t('app.install.link')}</Text>
                      <Text as="p" tone="subdued">{t('app.install.link.body')}</Text>
                    </BlockStack>
                    <InstallLink app={app} />
                  </BlockStack>
                </Card>
              ) : null}
            </>
          ) : (
            <>
              <fieldset className="dfd-choices" disabled={!canManage || pending}>
                <legend>{t('app.distribution.select')}</legend>
                {METHODS.map((key) => (
                  <label key={key} className="dfd-choice">
                    <span className="dfd-choice__name">
                      <input type="radio" name="method" value={key} checked={method === key} onChange={() => setMethod(key)} />
                      {t(`app.distribution.${key}`)}
                    </span>
                    <span>{t(`app.distribution.${key}.body`)}</span>
                    {POINTS.map((point) => (
                      <span key={point} className="dfd-choice__point">
                        <Icon name="check" size={16} />
                        {t(`app.distribution.${key}.${point}`)}
                      </span>
                    ))}
                  </label>
                ))}
              </fieldset>
              <Card>
                <InlineStack align="space-between" blockAlign="center" gap="300">
                  <Text as="p">{t(canManage ? 'app.distribution.once' : 'app.manage.no')}</Text>
                  {canManage ? (
                    <Button
                      variant="primary"
                      disabled={method === null}
                      loading={pending}
                      onClick={() => {
                        if (method) run(() => chooseDistribution(orgId, app.id, method, app.version), 'app.distribution.chosen');
                      }}
                    >
                      {t('app.distribution.confirm')}
                    </Button>
                  ) : null}
                </InlineStack>
              </Card>
            </>
          )}
        </BlockStack>
      </div>
    </Page>
  );
}
