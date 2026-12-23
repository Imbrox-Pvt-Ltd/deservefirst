'use client';

/**
 * Web · components/auth/PersonNameFields.tsx
 * First and last name, as asked wherever an account begins.
 * Layer: web.
 */

import { InlineGrid, TextField, useTranslate } from '@deservefirst/ui';

export function PersonNameFields({
  firstName,
  lastName,
  onFirstName,
  onLastName,
  disabled,
}: {
  readonly firstName: string;
  readonly lastName: string;
  onFirstName(value: string): void;
  onLastName(value: string): void;
  readonly disabled?: boolean;
}) {
  const t = useTranslate();
  return (
    <InlineGrid columns={2} gap="300">
      <TextField
        label={t('auth.field.firstName')}
        value={firstName}
        autoComplete="given-name"
        disabled={disabled}
        onChange={onFirstName}
      />
      <TextField
        label={t('auth.field.lastName')}
        value={lastName}
        autoComplete="family-name"
        disabled={disabled}
        onChange={onLastName}
      />
    </InlineGrid>
  );
}
