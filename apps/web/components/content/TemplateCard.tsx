'use client';

/**
 * Web · components/content/TemplateCard.tsx
 * Which of the live theme's templates draws this record.
 *
 * A template the record names but the live theme does not have is still listed,
 * and said to be missing: dropping it from the list would silently change what
 * the next save stores.
 * Layer: web.
 */

import { Card, Select, useTranslate } from '@deservefirst/ui';

export function TemplateCard({
  value,
  onChange,
  options,
  disabled,
  error,
}: {
  value: string;
  onChange(next: string): void;
  options: readonly string[];
  disabled?: boolean;
  error?: string;
}) {
  const t = useTranslate();
  const missing = value !== '' && !options.includes(value);

  return (
    <Card title={t('cms.template.label')}>
      <Select
        label={t('cms.template.label')}
        labelHidden
        value={value}
        disabled={disabled}
        onChange={onChange}
        error={error}
        helpText={options.length === 0 && !missing ? t('cms.template.none') : undefined}
        options={[
          { value: '', label: t('cms.template.default') },
          ...options.map((name) => ({ value: name, label: name })),
          ...(missing ? [{ value, label: t('cms.template.missing', { name: value }) }] : []),
        ]}
      />
    </Card>
  );
}
