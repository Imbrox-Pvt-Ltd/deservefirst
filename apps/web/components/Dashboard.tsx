'use client';

/**
 * Web · components/Dashboard.tsx
 * A dashboard, rendered from whatever the modules contributed.
 *
 * This file knows nothing about products, requests or stock. It knows about
 * widgets — which is the same bargain as the navigation and the settings
 * overlay, applied to the first screen a merchant sees. Enabling a module makes
 * its card appear; disabling one makes it vanish; nobody edits this file for
 * either.
 *
 * Home has a layout of its own, in `home/StoreHome.tsx`; the other slots are
 * tiles in a grid.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

import { Banner, BlockStack, Page, useTranslate } from '@deservefirst/ui';

import type { DashboardWidgetDto } from '../lib/types';
import { StoreHome } from './home/StoreHome';
import { NothingYet, WidgetGrid } from './home/widgets';

export interface DashboardProps {
  readonly handle: string;
  /**
   * Home greets by name — the merchant's OWN store name, interpolated as a
   * value and never translated (**B67-003**). Absent on the other two slots,
   * which do not greet anybody.
   */
  readonly storeName?: string;
  /** Null when they could not be read, which is not a store without any. */
  readonly widgets: readonly DashboardWidgetDto[] | null;
  /**
   * The other slots are titled for what they show, as KEYS (**B82-028**).
   *
   * Two props rather than one, and separate from `storeName`, because that is
   * the defect this closes: analytics and growth were passing their SUBTITLE
   * through `storeName`, so one prop carried a merchant's record on one screen
   * and platform copy on two others. A sweep that decides what is copy from the
   * attribute's NAME cannot see that — nothing called `storeName` looks like
   * chrome — which is the whole of **B82-028**'s argument about the name axis.
   */
  readonly titleKey?: string;
  readonly subtitleKey?: string;
  /** Something true of the whole store, said above every card. */
  readonly notice?: ReactNode;
}

export function Dashboard(props: DashboardProps) {
  const { handle, storeName, widgets, notice } = props;
  return props.titleKey ? (
    <Tiles {...props} titleKey={props.titleKey} />
  ) : (
    <StoreHome handle={handle} storeName={storeName ?? handle} widgets={widgets} notice={notice} />
  );
}

function Tiles({ handle, widgets: given, titleKey, subtitleKey, notice }: DashboardProps & { titleKey: string }) {
  const router = useRouter();
  const t = useTranslate();

  const widgets = given ?? [];

  return (
    <Page
      title={t(titleKey)}
      subtitle={subtitleKey ? t(subtitleKey) : undefined}
    >
      <BlockStack gap="400">
        {notice}
        {given === null ? (
          <Banner tone="critical">{t('dashboard.failed')}</Banner>
        ) : widgets.length === 0 ? (
          <NothingYet />
        ) : (
          <WidgetGrid widgets={widgets} onOpen={(href) => router.push(href.replace(':handle', handle))} />
        )}
      </BlockStack>
    </Page>
  );
}
