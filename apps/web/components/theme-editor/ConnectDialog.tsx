'use client';

/**
 * Web · components/theme-editor/ConnectDialog.tsx
 * Choosing the field a setting shows: one of the page's own, or one of an entry.
 *
 * Only fields the setting can show are offered, so there is no wrong answer to
 * pick. A header, a footer and the home page are about no record, and there an
 * entry is the only place to choose from.
 * Layer: web.
 */

import { useState } from 'react';

import { writeSource } from '@deservefirst/contracts';
import { BlockStack, Modal, Select, Text, useTranslate } from '@deservefirst/ui';

import { MatchSearch } from './MatchSearch';
import { ResourcePicker } from './ResourcePicker';
import type { SettingDefinition } from './SettingInput';
import type { ThemeAbout } from './types';

export function ConnectDialog({
  setting,
  about,
  onClose,
  onConnect,
}: {
  readonly setting: SettingDefinition;
  readonly about: ThemeAbout | null;
  onClose(): void;
  onConnect(source: string): void;
}) {
  const t = useTranslate();
  // An entry's own fields can only be listed once its type is known.
  const own = about?.record === 'entry' ? (about.contentType ? 'entry' : null) : (about?.record ?? null);
  const [from, setFrom] = useState<'own' | 'entry'>(own ? 'own' : 'entry');
  const [type, setType] = useState('');
  const [handle, setHandle] = useState('');
  const fits = { fits: setting.type, ...(setting.metaobject_type ? { entryType: setting.metaobject_type } : {}) };

  const ownField = (key: string) => {
    if (own === 'entry') return writeSource({ from: 'entry', key });
    const [namespace = '', name = ''] = key.split('.');
    return writeSource({ from: 'record', record: own!, namespace, key: name });
  };

  return (
    <Modal
      open
      title={t('themes.connect.title', { name: setting.label ?? setting.id ?? '' })}
      onClose={onClose}
      secondaryAction={{ content: t('products.archive.cancel'), onAction: onClose }}
    >
      <BlockStack gap="300">
        <Text as="p" tone="subdued">
          {t('themes.connect.about')}
        </Text>
        {own ? (
          <Select
            label={t('themes.connect.where')}
            value={from}
            onChange={(next) => setFrom(next as 'own' | 'entry')}
            options={[
              { value: 'own', label: t(`themes.connect.from.${own}`) },
              { value: 'entry', label: t('themes.connect.from.named') },
            ]}
          />
        ) : null}
        {from === 'own' ? (
          <MatchSearch
            key="own"
            type="content_field"
            from={own === 'entry' ? { ...fits, of: about!.contentType! } : { ...fits, record: own! }}
            onPick={({ handle: key }) => onConnect(ownField(key))}
          />
        ) : (
          <>
            <ResourcePicker
              type="content_type"
              label={t('themes.picker.contentType.label')}
              value={type}
              onChange={(next) => {
                setType(next);
                setHandle('');
              }}
            />
            {type === '' ? null : (
              <ResourcePicker
                key={type}
                type="entry"
                from={{ of: type }}
                label={t('themes.picker.entry.label')}
                value={handle}
                onChange={setHandle}
              />
            )}
            {handle === '' ? null : (
              <BlockStack gap="150">
                <Text as="span" variant="bodyMd">
                  {t('themes.picker.field.label')}
                </Text>
                <MatchSearch
                  key={type}
                  type="content_field"
                  from={{ ...fits, of: type }}
                  onPick={({ handle: key }) => onConnect(writeSource({ from: 'named', type, handle, key }))}
                />
              </BlockStack>
            )}
          </>
        )}
      </BlockStack>
    </Modal>
  );
}
