'use client';

/**
 * Web · components/content/TemplateCard.tsx
 * Which of the live theme's templates draws this record.
 *
 * A template the record names but the live theme does not have is still listed,
 * and said to be missing: dropping it from the list would silently change what
 * the next save stores. The eye opens the record as it is drawn now; one that
 * was never saved has nothing to look at yet.
 * Layer: web.
 */

import { Button, Card, Select, useTranslate } from '@deservefirst/ui';

export function TemplateCard({
  value,
  onChange,
  options,
  of,
  preview,
  disabled,
  error,
}: {
  value: string;
  onChange(next: string): void;
  options: readonly string[];
  /** What is drawn with it. */
  of: 'article' | 'page' | 'blog' | 'entry';
  /** Where the record can be looked at, with what that place shows. */
  preview?: { readonly content: string; readonly url: string };
  disabled?: boolean;
  error?: string;
}) {
  const t = useTranslate();
  const label = t(of === 'page' ? 'cms.template.page' : 'cms.template.label');
  const missing = value !== '' && !options.includes(value);

  return (
    <Card
      title={label}
      actions={(
        <Button
          variant="tertiary"
          icon="view"
          disabled={!preview}
          url={preview?.url}
          external
          accessibilityLabel={preview?.content ?? t('cms.preview')}
        />
      )}
    >
      <Select
        label={label}
        labelHidden
        value={value}
        disabled={disabled}
        onChange={onChange}
        error={error}
        options={[
          { value: '', label: t(`cms.template.default.${of}`) },
          ...options.map((name) => ({ value: name, label: name })),
          ...(missing ? [{ value, label: t('cms.template.missing', { name: value }) }] : []),
        ]}
      />
    </Card>
  );
}
