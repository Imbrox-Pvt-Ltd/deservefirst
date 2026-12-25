'use client';

/**
 * Web · components/developer/InstallLink.tsx
 * The address that asks one store to install an app.
 *
 * It opens the consent screen of that store, where somebody who may add apps
 * there says yes or no. The address itself gives nothing.
 * Layer: web.
 */

import { useState } from 'react';

import { BlockStack, TextField, useTranslate } from '@deservefirst/ui';

import { consentPath, storeHandleIn } from '../../lib/install-link';
import type { AppDetailDto } from '../../lib/types';
import { Copied } from './Facts';

export function InstallLink({ app }: { readonly app: AppDetailDto }) {
  const t = useTranslate();
  const [store, setStore] = useState('');
  const handle = storeHandleIn(store);
  const path = handle ? consentPath(app, handle) : null;

  return (
    <BlockStack gap="300">
      <TextField
        label={t('app.install.store')}
        value={store}
        onChange={setStore}
        autoComplete="off"
        helpText={t('app.install.store.help')}
        error={store.trim() !== '' && !handle ? t('app.install.store.error') : undefined}
      />
      {/* Written after somebody typed, so in a browser. */}
      {path ? <Copied value={`${window.location.origin}${path}`} label={t('app.install.copy')} /> : null}
    </BlockStack>
  );
}
