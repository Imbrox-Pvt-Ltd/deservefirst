'use client';

/**
 * Web · components/developer/ScopePicker.tsx
 * The scopes of an app as a list to tick, for whoever does not know the names.
 * Layer: web.
 */

import { useState } from 'react';

import { BlockStack, Checkbox, Modal, Text, TextField, useTranslate } from '@deservefirst/ui';

import type { AppScopeDto } from '../../lib/types';

export function ScopePicker({ scopes, chosen, onChoose, onClose }: {
  readonly scopes: readonly AppScopeDto[];
  readonly chosen: readonly string[];
  readonly onChoose: (keys: readonly string[]) => void;
  readonly onClose: () => void;
}) {
  const t = useTranslate();
  const [picked, setPicked] = useState(chosen);
  const [find, setFind] = useState('');
  const term = find.trim().toLocaleLowerCase();
  const features = new Map<string, AppScopeDto[]>();
  for (const scope of scopes) {
    if (term && ![scope.key, scope.label, scope.feature].some((word) => word.toLocaleLowerCase().includes(term))) continue;
    features.set(scope.feature, [...(features.get(scope.feature) ?? []), scope]);
  }

  return (
    <Modal
      open
      holdsWork
      title={t('app.version.scopes.pick')}
      onClose={onClose}
      secondaryAction={{ content: t('partnerStores.dev.cancel'), onAction: onClose }}
      primaryAction={{ content: t('app.version.scopes.use'), onAction: () => onChoose(picked) }}
    >
      <BlockStack gap="300">
        <TextField
          label={t('app.version.scopes.search')}
          labelHidden
          type="search"
          placeholder={t('app.version.scopes.search')}
          autoComplete="off"
          value={find}
          onChange={setFind}
        />
        {features.size === 0 ? <Text as="p" tone="subdued">{t('developer.search.none')}</Text> : null}
        {[...features].map(([feature, entries]) => (
          <BlockStack key={feature} gap="100">
            <Text as="h3" variant="headingSm">{feature}</Text>
            {entries.map((scope) => (
              <Checkbox
                key={scope.key}
                label={scope.restricted ? t('app.scope.needsApproval', { name: scope.label }) : scope.label}
                helpText={scope.key}
                checked={picked.includes(scope.key)}
                onChange={(on) => setPicked(on ? [...picked, scope.key] : picked.filter((key) => key !== scope.key))}
              />
            ))}
          </BlockStack>
        ))}
      </BlockStack>
    </Modal>
  );
}
