'use client';

/**
 * Web · components/content/FieldTools.tsx
 * Narrows and sorts a list by the store's own fields.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { isFieldToken, itemKind, type SavedView } from '@deservefirst/contracts';
import {
  BlockStack, Box, Button, InlineStack, Modal, Select, Text, TextField, useListState, useTranslate,
} from '@deservefirst/ui';

import {
  conditionsFor, tokensFor, valuesNeeded,
  type FieldCondition, type FieldListData, type ListedField,
} from '../../lib/field-lists';

export function FieldTools({ list, views }: {
  readonly list: FieldListData;
  /** The tabs above: what is chosen here comes on top of the open one. */
  readonly views: readonly SavedView[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    navigate: (url, { replace }) => (replace ? router.replace(url, { scroll: false }) : router.push(url)),
  }, views);
  const [asking, setAsking] = useState(false);
  if (list.fields.length === 0) return null;

  const { sort } = state.query;
  const sortable = list.fields.filter((field) => field.sortable);
  return (
    <Box padding="300" borderBlockEndWidth="025" borderColor="border">
      <BlockStack gap="200">
        <InlineStack gap="300" blockAlign="end">
          <Button size="slim" disabled={!list.ready} onClick={() => setAsking(true)}>
            {t('fieldList.filter')}
          </Button>
          {sortable.length > 0 ? (
            <Select
              label={t('fieldList.sort')}
              disabled={!list.ready}
              value={sort && isFieldToken(sort.field) ? `${sort.field} ${sort.direction}` : ''}
              onChange={(value) => {
                const [field, direction] = value.split(' ');
                state.setSort(field ? { field, direction: direction === 'desc' ? 'desc' : 'asc' } : null);
              }}
              options={[
                { value: '', label: t('fieldList.sort.none') },
                ...sortable.flatMap(({ token, name }) => [
                  { value: `${token} asc`, label: t('fieldList.sort.up', { field: name }) },
                  { value: `${token} desc`, label: t('fieldList.sort.down', { field: name }) },
                ]),
              ]}
            />
          ) : null}
        </InlineStack>
        <div role="status">
          {list.ready ? null : (
            <Text as="p" tone="subdued" variant="bodySm">
              {t(list.total > 0 ? 'fieldList.building.progress' : 'fieldList.building', { done: list.done, total: list.total })}
            </Text>
          )}
          {list.repeated > 0 ? (
            <Text as="p" tone="subdued" variant="bodySm">{t('fieldList.repeated', { count: list.repeated })}</Text>
          ) : null}
        </div>
      </BlockStack>
      {asking ? (
        <Ask
          fields={list.fields}
          onClose={() => setAsking(false)}
          onAsk={(field, condition, first, second) => {
            setAsking(false);
            state.setFilters(field.token, tokensFor(field.token, condition, first, second));
          }}
        />
      ) : null}
    </Box>
  );
}

function Ask({ fields, onClose, onAsk }: {
  readonly fields: readonly ListedField[];
  onClose(): void;
  onAsk(field: ListedField, condition: FieldCondition, first: string, second: string): void;
}) {
  const t = useTranslate();
  const [field, setField] = useState(fields[0]!);
  const [condition, setCondition] = useState<FieldCondition>(conditionsFor(fields[0]!)[0]!);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const needed = valuesNeeded(condition);
  const complete = (needed < 1 || first.trim() !== '') && (needed < 2 || second.trim() !== '');
  const kind = itemKind(field.type);

  const input = (label: string, value: string, onChange: (value: string) => void) =>
    kind === 'boolean' ? (
      <Select
        label={label}
        value={value}
        onChange={onChange}
        options={[
          { value: '', label: t('fieldList.choose') },
          { value: 'true', label: t('common.yes') },
          { value: 'false', label: t('common.no') },
        ]}
      />
    ) : (
      <TextField
        label={label}
        value={value}
        autoComplete="off"
        type={kind === 'date' || kind === 'date_time' ? 'date' : ['integer', 'decimal', 'rating'].includes(kind) ? 'number' : 'text'}
        onChange={onChange}
      />
    );

  return (
    <Modal
      open
      title={t('fieldList.filter')}
      onClose={onClose}
      primaryAction={{ content: t('fieldList.apply'), disabled: !complete, onAction: () => onAsk(field, condition, first, second) }}
      secondaryAction={{ content: t('cms.cancel'), onAction: onClose }}
    >
      <BlockStack gap="300">
        <Select
          label={t('fieldList.field')}
          value={field.token}
          options={fields.map(({ token, name }) => ({ value: token, label: name }))}
          onChange={(token) => {
            const next = fields.find((candidate) => candidate.token === token)!;
            setField(next);
            setCondition(conditionsFor(next)[0]!);
            setFirst('');
            setSecond('');
          }}
        />
        <Select
          label={t('fieldList.condition')}
          value={condition}
          options={conditionsFor(field).map((value) => ({ value, label: t(`fieldList.condition.${value}`) }))}
          onChange={(value) => setCondition(value as FieldCondition)}
        />
        {needed > 0 ? input(t(needed === 2 ? 'fieldList.from' : 'fieldList.value'), first, setFirst) : null}
        {needed > 1 ? input(t('fieldList.to'), second, setSecond) : null}
      </BlockStack>
    </Modal>
  );
}
