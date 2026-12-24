'use client';

/**
 * Web · components/custom-fields/KindSelect.tsx
 * What a field holds: one kind, and whether it is one value or a list of them.
 *
 * Two questions rather than one long list, because every kind that can be
 * listed would be there twice. A kind that cannot be is always one value.
 * Layer: web.
 */

import { CUSTOM_FIELD_TYPES, itemKind, type CustomFieldType } from '@deservefirst/contracts';
import { Select, useTranslate } from '@deservefirst/ui';

/** Words first, then numbers, dates, places to go and things to point at. */
const KINDS: readonly CustomFieldType[] = [
  'single_line_text', 'multi_line_text', 'rich_text',
  'integer', 'decimal', 'rating',
  'date', 'date_time',
  'boolean', 'color',
  'url', 'link',
  'file_reference', 'metaobject_reference', 'page_reference', 'article_reference', 'blog_reference', 'mixed_reference',
];
const listOf = (kind: string) => `list.${kind}` as CustomFieldType;
const canBeListed = (kind: string) => CUSTOM_FIELD_TYPES.includes(listOf(kind));

export function KindSelect({ label, name, value, disabled, helpText, error, onChange }: {
  readonly label: string;
  /** The field's name, where several of these stand on one screen. Its label is then only heard. */
  readonly name?: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly helpText?: string;
  readonly error?: string;
  onChange(type: CustomFieldType): void;
}) {
  const t = useTranslate();
  const kind = itemKind(value) as CustomFieldType;
  const listed = kind !== value;
  const about = (words: string) => (name === undefined ? words : t('kit.about', { name, value: words }));
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start', flex: '1 1 260px', minWidth: 0 }}>
      <div style={{ flex: '1 1 150px', minWidth: 0 }}>
        <Select
          label={about(label)}
          labelHidden={name !== undefined}
          value={kind}
          disabled={disabled}
          helpText={helpText}
          error={error}
          options={KINDS.map((one) => ({ value: one, label: t(`metaobject.fieldType.${one}`) }))}
          onChange={(next) => onChange(listed && canBeListed(next) ? listOf(next) : (next as CustomFieldType))}
        />
      </div>
      {canBeListed(kind) ? (
        <div style={{ flex: '0 1 140px' }}>
          <Select
            label={about(t('fieldKind.many'))}
            labelHidden={name !== undefined}
            value={listed ? 'list' : 'one'}
            disabled={disabled}
            options={[{ value: 'one', label: t('fieldKind.one') }, { value: 'list', label: t('fieldKind.list') }]}
            onChange={(next) => onChange(next === 'list' ? listOf(kind) : kind)}
          />
        </div>
      ) : null}
    </div>
  );
}
