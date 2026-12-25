'use client';

/**
 * Web · components/settings-pages/index.tsx
 * The pages inside General and Organization: how each is headed, and its body.
 * Layer: web.
 */

import { organizationPaths, settingsPaths } from '@deservefirst/contracts';
import { Badge, Button, InlineStack, Menu, type Translator } from '@deservefirst/ui';
import type { ReactNode } from 'react';

import { logFileAddress, type SettingsPage } from '../../lib/settings-pages';
import { ActivityLog } from './ActivityLog';
import { ArchiveBusiness, BusinessDetails } from './BusinessDetails';
import { BrandSettings } from './BrandSettings';
import { ShopFields } from './ShopFields';

export interface SettingsPageHead {
  readonly title: string;
  readonly parent: { readonly title: string; readonly href: string };
  readonly badge?: ReactNode;
  readonly actions?: ReactNode;
}

export function settingsPageHead(t: Translator, handle: string, page: SettingsPage): SettingsPageHead {
  const general = { title: t('settings.section.general'), href: settingsPaths.general(handle) };
  switch (page.kind) {
    case 'metafields': {
      const definitions = settingsPaths.entityMetafields(handle, 'shop');
      return {
        title: t('settings.shopFields'),
        parent: general,
        actions: page.mayDefine ? <Button url={definitions}>{t('settings.shopFields.definitions')}</Button> : undefined,
      };
    }
    case 'branding':
      return { title: t('settings.brand'), parent: general };
    case 'audit':
      return {
        title: t('settings.activity'),
        parent: general,
        actions: page.log.entries.length > 0 ? (
          <Button
            icon="download"
            // A file: the browser saves it and stays here.
            onClick={() => window.location.assign(logFileAddress(handle, page.only))}
          >
            {t('settings.activity.export')}
          </Button>
        ) : undefined,
      };
    case 'business':
      return {
        title: page.entity.name,
        parent: { title: t('settings.section.organization-details'), href: organizationPaths.details(page.organizationId) },
        badge: (
          <Badge tone={page.entity.archivedAt ? undefined : 'success'}>
            {t(page.entity.archivedAt ? 'organization.entities.archived' : 'organization.entities.active')}
          </Badge>
        ),
        actions: (
          <InlineStack gap="200">
            {page.stores.length > 0 ? (
              <Menu
                label={t('settings.business.usedBy')}
                align="end"
                // Through the door, which opens the store for this session too.
                items={page.stores.map((store) => ({ content: store.name, url: `/enter/${store.handle}` }))}
              />
            ) : null}
            {page.mayChange ? <ArchiveBusiness entity={page.entity} used={page.stores.length > 0} /> : null}
          </InlineStack>
        ),
      };
  }
}

export function SettingsPageBody({ handle, page, canManage, onGo }: {
  readonly handle: string;
  readonly page: SettingsPage;
  /** Whether this person may change the store's settings. */
  readonly canManage: boolean;
  onGo(href: string): void;
}) {
  switch (page.kind) {
    case 'metafields':
      return <ShopFields handle={handle} page={page} canManage={canManage} />;
    case 'branding':
      return <BrandSettings page={page} canManage={canManage} />;
    case 'audit':
      return <ActivityLog handle={handle} page={page} onGo={onGo} />;
    case 'business':
      return <BusinessDetails key={page.entity.id} page={page} />;
  }
}
