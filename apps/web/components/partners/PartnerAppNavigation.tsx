'use client';

/**
 * Web · components/partners/PartnerAppNavigation.tsx
 * The icon that stands beside an app's name in the admin of the stores that
 * have it. The API cleans the drawing and decides whether it is one.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { APP_ICON_MAX_BYTES, partnerPaths } from '@deservefirst/contracts';
import {
  Banner, BlockStack, Button, Card, ContextualSaveBar, InlineStack, Page, Text, toast, useTranslate,
} from '@deservefirst/ui';

import { saveAppIcon } from '../../app/actions/partner-records';
import { attempt } from '../../lib/content-attempt';
import type { PartnerAppAboutDto } from '../../lib/partner-records';
import { useUnsavedChanges } from '../platform/UnsavedGuard';
import { useFormWork } from '../platform/use-form-work';
import { useRefusalFocus } from '../use-refusal-focus';
import { AppIcon } from './AppIcon';

export function PartnerAppNavigation({ partnerId, app, canManage }: {
  readonly partnerId: string;
  readonly app: PartnerAppAboutDto;
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [stored, setStored] = useState(app.navigationIcon);
  const [icon, setIcon] = useState(app.navigationIcon);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useFormWork(setError);
  const reason = useRefusalFocus(error, pending);
  const dirty = icon !== stored;
  useUnsavedChanges(dirty);

  const read = async (file: File | undefined) => {
    if (picker.current) picker.current.value = '';
    if (!file) return;
    setError(null);
    if (file.size > APP_ICON_MAX_BYTES) {
      return setError(t('partner.appNav.error.size', { max: APP_ICON_MAX_BYTES / 1024 }));
    }
    const text = await file.text();
    if (!/<svg[\s>]/i.test(text)) return setError(t('partner.appNav.error.notSvg'));
    setIcon(text);
  };

  const save = () => {
    setError(null);
    work(async () => {
      const result = await attempt(() => saveAppIcon(partnerId, app.id, icon));
      if (!result.ok || !result.data) return setError(t(result.reason ?? 'state.actionFailed', result.params));
      setStored(result.data.navigationIcon);
      setIcon(result.data.navigationIcon);
      toast(t('state.saved'));
      router.refresh();
    });
  };

  return (
    <Page
      title={t('partner.appNav.title')}
      backAction={{ content: app.name, url: partnerPaths.appOverview(partnerId, app.id) }}
    >
      {dirty ? (
        <ContextualSaveBar
          saveAction={{ onAction: save, loading: pending, disabled: pending }}
          discardAction={{ onAction: () => { setIcon(stored); setError(null); } }}
        />
      ) : null}
      <BlockStack gap="400">
        {error ? (
          <div ref={reason} tabIndex={-1}>
            <Banner tone="critical" title={t('state.actionFailed')}><Text as="p">{error}</Text></Banner>
          </div>
        ) : null}
        <Card title={t('partner.appNav.icon')} description={t('partner.appNav.icon.body')}>
          <BlockStack gap="400">
            <InlineStack gap="300" blockAlign="center">
              <AppIcon svg={icon} />
              {canManage ? (
                <>
                  <input
                    ref={picker}
                    type="file"
                    accept=".svg,image/svg+xml"
                    aria-label={t('partner.appNav.upload')}
                    tabIndex={-1}
                    className="df-visually-hidden"
                    onChange={(event) => void read(event.target.files?.[0])}
                  />
                  <Button disabled={pending} onClick={() => picker.current?.click()}>
                    {t(icon ? 'partner.appNav.replace' : 'partner.appNav.upload')}
                  </Button>
                  {icon ? (
                    <Button variant="tertiary" tone="critical" disabled={pending} onClick={() => setIcon(null)}>
                      {t('partner.appNav.remove')}
                    </Button>
                  ) : null}
                </>
              ) : null}
            </InlineStack>
            <Text as="p" variant="bodySm" tone="subdued">
              {canManage ? t('partner.appNav.rules', { max: APP_ICON_MAX_BYTES / 1024 }) : t('partner.appNav.readOnly')}
            </Text>
          </BlockStack>
        </Card>
        <Card title={t('partner.appNav.preview')}>
          <div className="dfp-navpreview">
            <AppIcon svg={icon} row />
            <Text as="span">{app.name}</Text>
          </div>
        </Card>
      </BlockStack>
    </Page>
  );
}
