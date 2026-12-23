'use client';

/**
 * Web · components/custom-fields/EntryPicker.tsx
 * Choose an entry of one content type, or several.
 *
 * Choosing one closes it. For a list it stays open, and what is already in the
 * list says so, because picking the next one is what somebody does next.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';

import { storePaths } from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Button, InlineStack, Link, Modal, Spinner, Text, TextField, useTranslate,
} from '@deservefirst/ui';

import { findEntries } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import type { EntryChoice } from '../../lib/custom-field-form';
import { useRefusalText, type Refusal } from '../content/SaveFrame';

export function EntryPicker({
  handle,
  title,
  contentTypeId,
  chosen,
  several,
  onChoose,
  onClose,
}: {
  readonly handle: string;
  readonly title: string;
  readonly contentTypeId: string;
  readonly chosen: readonly string[];
  readonly several: boolean;
  onChoose(entry: EntryChoice): void;
  onClose(): void;
}) {
  const t = useTranslate();
  const text = useRefusalText();
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<readonly EntryChoice[] | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const turn = useRef(0);

  useEffect(() => {
    // Only the newest question may answer; a slow earlier one is out of date.
    const mine = ++turn.current;
    const timer = setTimeout(async () => {
      const result = await attempt(() => findEntries(contentTypeId, search));
      if (mine !== turn.current) return;
      setRefusal(result.ok ? null : result);
      if (result.data) setFound(result.data);
    }, search === '' ? 0 : 250);
    return () => clearTimeout(timer);
  }, [contentTypeId, search]);

  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      secondaryAction={{ content: t(several ? 'customField.picker.done' : 'cms.cancel'), onAction: onClose }}
    >
      <BlockStack gap="300">
        <TextField
          label={t('customField.picker.search')}
          type="search"
          value={search}
          autoComplete="off"
          onChange={setSearch}
        />
        <div role="status">
          {refusal ? (
            <Banner tone="critical" title={t('customField.picker.failed')}>
              <Text as="p">{text(refusal)}</Text>
            </Banner>
          ) : found === null ? (
            <Spinner />
          ) : found.length === 0 ? (
            <Text as="p">
              {t(search === '' ? 'customField.picker.none' : 'customField.picker.noMatch')}{' '}
              {search === '' ? (
                <Link url={storePaths.metaobject(handle, contentTypeId)}>{t('customField.picker.add')}</Link>
              ) : null}
            </Text>
          ) : null}
        </div>
        {(found ?? []).map((entry) => {
          const held = chosen.includes(entry.id);
          return (
            <InlineStack key={entry.id} align="space-between" blockAlign="center" gap="200">
              <InlineStack gap="200" blockAlign="center">
                <Text as="span" breakWord>{entry.name}</Text>
                {entry.status === 'draft' ? <Badge tone="info">{t('metaobject.status.draft')}</Badge> : null}
              </InlineStack>
              <Button
                size="slim"
                disabled={held}
                accessibilityLabel={t('customField.picker.choose', { name: entry.name })}
                onClick={() => {
                  onChoose(entry);
                  if (!several) onClose();
                }}
              >
                {t(held ? 'customField.picker.chosen' : 'customField.picker.pick')}
              </Button>
            </InlineStack>
          );
        })}
      </BlockStack>
    </Modal>
  );
}
