'use client';

/**
 * Web · components/custom-fields/EntryPicker.tsx
 * Choose an entry, a page, a post or a blog, or several of them.
 *
 * A field that takes entries of any type asks for the type first, because names
 * are only looked for within one.
 * Choosing one closes it. For a list it stays open, and what is already in the
 * list says so, because picking the next one is what somebody does next.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';

import { storePaths } from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Button, InlineStack, Link, Modal, Select, Spinner, Text, TextField, useTranslate,
} from '@deservefirst/ui';

import { findContentTypes, findEntries, findRecords } from '../../app/actions/custom-fields';
import { attempt } from '../../lib/content-attempt';
import type { EntryChoice, RecordChoiceKind } from '../../lib/custom-field-form';
import { useRefusalText, type Refusal } from '../content/SaveFrame';

export function EntryPicker({
  handle,
  title,
  kind,
  contentTypeId,
  contentTypeIds,
  chosen,
  several,
  onChoose,
  onClose,
}: {
  readonly handle: string;
  readonly title: string;
  readonly kind: 'entry' | RecordChoiceKind;
  /** The one content type an entry field names. */
  readonly contentTypeId: string | null;
  /** The types a mixed field is limited to. Absent means any. */
  readonly contentTypeIds?: readonly string[];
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
  const [type, setType] = useState(contentTypeId ?? '');
  const [types, setTypes] = useState<readonly { readonly id: string; readonly name: string }[] | null>(null);
  const asksType = kind === 'entry' && contentTypeId === null;

  useEffect(() => {
    if (!asksType) return;
    void attempt(findContentTypes).then((result) => {
      setRefusal(result.ok ? null : result);
      const offered = (result.data ?? []).filter(({ id }) => !contentTypeIds?.length || contentTypeIds.includes(id));
      if (!result.data) return;
      setTypes(offered);
      setType((current) => current || (offered[0]?.id ?? ''));
    });
  }, [asksType, contentTypeIds]);

  /** One added in another tab is there on the way back. */
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((current) => current + 1);
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);

  useEffect(() => {
    // Only the newest question may answer; a slow earlier one is out of date.
    const mine = ++turn.current;
    if (kind === 'entry' && type === '') return;
    const timer = setTimeout(async () => {
      const result = await attempt(() => kind === 'entry' ? findEntries(type, search) : findRecords(kind, search));
      if (mine !== turn.current) return;
      setRefusal(result.ok ? null : result);
      if (result.data) setFound(result.data);
    }, search === '' ? 0 : 250);
    return () => clearTimeout(timer);
  }, [kind, type, search, round]);

  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      secondaryAction={{ content: t(several ? 'customField.picker.done' : 'cms.cancel'), onAction: onClose }}
    >
      <BlockStack gap="300">
        {asksType && types && types.length > 0 ? (
          <Select
            label={t('customField.contentType')}
            value={type}
            onChange={(next) => {
              setFound(null);
              setType(next);
            }}
            options={types.map(({ id, name }) => ({ value: id, label: name }))}
          />
        ) : null}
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
          ) : asksType && types?.length === 0 ? (
            <Text as="p">{t('customField.picker.noTypes')}</Text>
          ) : found === null ? (
            <Spinner />
          ) : found.length === 0 ? (
            <Text as="p">
              {t(search === '' ? (kind === 'entry' ? 'customField.picker.none' : `customField.picker.none.${kind}`) : 'customField.picker.noMatch')}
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
        {kind === 'entry' && type !== '' ? (
          <Link external url={storePaths.metaobjectEntry(handle, type, 'new')}>{t('customField.picker.add')}</Link>
        ) : null}
      </BlockStack>
    </Modal>
  );
}
