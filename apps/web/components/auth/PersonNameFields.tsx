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
  floating = false,
}: {
  readonly firstName: string;
  readonly lastName: string;
  onFirstName(value: string): void;
  onLastName(value: string): void;
  readonly disabled?: boolean;
  /** The label stands in the field, as on the sign-up card. */
  readonly floating?: boolean;
}) {
  const t = useTranslate();
  const shape = floating ? 'df-float' : undefined;
  const placeholder = floating ? ' ' : undefined;
  return (
    <InlineGrid columns={2} gap={floating ? '200' : '300'}>
      <div className={shape}>
        <TextField
          label={t('auth.field.firstName')}
          value={firstName}
          autoComplete="given-name"
          disabled={disabled}
          onChange={onFirstName}
          placeholder={placeholder}
        />
      </div>
      <div className={shape}>
        <TextField
          label={t('auth.field.lastName')}
          value={lastName}
          autoComplete="family-name"
          disabled={disabled}
          onChange={onLastName}
          placeholder={placeholder}
        />
      </div>
    </InlineGrid>
  );
}
