'use client';

/**
 * Web · components/CreateForm.tsx
 * The one create screen, rendered from a field list.
 *
 * It lands on the new record's detail screen rather than back on the list. The
 * merchant was in the middle of something — adding a product means adding its
 * variants and images next — and bouncing them to a list makes them find the
 * row they just made before they can carry on.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Banner, BlockStack, Box, Card, Layout, Page, Select, Text, TextField, useTranslate } from '@deservefirst/ui';

import { createRecord } from '../app/actions/create';
import { CREATE_FORMS, type CreateField, type CreateKind } from '../lib/create-forms';
import { useGuardedPush, useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { createWords, wordsFor } from '../lib/declared-words';

export interface CreateFormProps {
  readonly kind: CreateKind;
  readonly handle: string;
  /** Options the page had to fetch, keyed by the field's `optionsFrom`. */
  readonly sources?: Readonly<Record<string, readonly { label: string; value: string }[]>>;
  /** The store's currency, for money fields. */
  readonly currency?: string;
}

export function CreateForm({ kind, handle, sources = {}, currency = 'USD' }: CreateFormProps) {
  const spec = CREATE_FORMS[kind];
  const router = useRouter();
  const go = useGuardedPush();

  const [start] = useState(() => {
    const first: Record<string, string> = {};
    for (const field of spec.fields) first[field.name] = initialValue(field, sources, first);
    return first;
  });
  const [values, setValues] = useState(start);
  useUnsavedChanges(spec.fields.some((field) => values[field.name] !== start[field.name]));
  const [error, setError] = useState<string | null>(null);
  const t = useTranslate();
  const [pending, startTransition] = useFormWork(setError);

  const optionsFor = (field: CreateField) =>
    field.optionsFrom ? (sources[field.optionsFrom] ?? []) : (field.options ?? []);

  const missing = spec.fields.filter(
    (field) => field.required && !(values[field.name] ?? '').trim(),
  );

  /**
   * A stable id, because the page header's button names it.
   *
   * One create screen renders at a time, so a constant is enough and a
   * generated id would only make the association harder to read.
   */
  const FORM_ID = 'create-form';

  const submit = () =>
    startTransition(async () => {
      const result = await createRecord(kind, handle, { ...values, currency: values.currency ?? currency });
      if (result.ok && result.id) {
        router.push(spec.detailPath(handle, result.id));
        router.refresh();
        return;
      }
      setError(result.error ?? t('state.actionFailed'));
    });

  return (
    <Page
      title={t(spec.labelKey)}
      backAction={{ onAction: () => go(spec.listPath(handle)) }}
      primaryAction={{
        content: wordsFor(t, `createForm.${kind}.submit`, spec.submitLabel),
        // Associated with the form below, so Enter in any field saves. The
        // button sits in the page header and is therefore not inside the form.
        formId: FORM_ID,
        loading: pending,
        // Disabled rather than hidden, so it is obvious that something is
        // outstanding rather than that the button is missing.
        disabled: missing.length > 0,
        onAction: submit,
      }}
      secondaryActions={[{ content: t('createForm.cancel'), onAction: () => go(spec.listPath(handle)) }]}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {error ? (
              <Banner tone="critical" title={t('state.actionFailed')}>
                <Text as="p">{error}</Text>
              </Banner>
            ) : null}

            <form
              id={FORM_ID}
              onSubmit={(event) => {
                event.preventDefault();
                // The same guard the button has: Enter must not save a record
                // that is missing a required field.
                if (missing.length === 0 && !pending) submit();
              }}
            >
            <Card>
              <Box padding="400">
                <BlockStack gap="400">
                  {spec.fields.map((field) => {
                    const value = values[field.name] ?? '';
                    const onChange = (next: string) =>
                      setValues((current) => ({ ...current, [field.name]: next }));
                    const name = createWords(t, kind, field.name, field.label) ?? '';
                    const label = field.required ? t('field.required', { label: name }) : name;
                    const helpText = createWords(t, kind, `${field.name}.help`, field.helpText);

                    if (field.kind === 'select') {
                      const options = optionsFor(field);
                      return (
                        <Select
                          key={field.name}
                          label={label}
                          helpText={
                            options.length === 0
                              ? t('createForm.help.empty')
                              : helpText
                          }
                          options={options as { label: string; value: string }[]}
                          value={value}
                          disabled={pending || options.length === 0}
                          onChange={onChange}
                        />
                      );
                    }

                    return (
                      <TextField
                        key={field.name}
                        label={label}
                        helpText={helpText}
                        placeholder={createWords(t, kind, `${field.name}.example`, field.placeholder)}
                        value={value}
                        autoComplete="off"
                        disabled={pending}
                        onChange={onChange}
                        {...(field.kind === 'textarea' ? { multiline: 5 } : {})}
                        {...(field.kind === 'email' ? { type: 'email' as const } : {})}
                        {...(field.kind === 'date' ? { type: 'date' as const } : {})}
                        {...(field.kind === 'money'
                          ? { type: 'number' as const, prefix: currency }
                          : {})}
                      />
                    );
                  })}
                </BlockStack>
              </Box>
            </Card>
            </form>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

/**
 * A select starts on its first option rather than blank.
 *
 * A required select showing nothing looks like a choice has been made until the
 * save is refused; every other field starts genuinely empty because there is no
 * sensible default for a name.
 */
function initialValue(
  field: CreateField,
  sources: Readonly<Record<string, readonly { label: string; value: string }[]>>,
  chosen: Readonly<Record<string, string>>,
): string {
  if (field.kind !== 'select') return '';
  const options = field.optionsFrom ? (sources[field.optionsFrom] ?? []) : (field.options ?? []);

  // A field that must differ from another starts on the first option that does.
  // Falling back to the first option when there is no second one is deliberate:
  // a store with one location genuinely cannot transfer, and the save says so
  // more clearly than a select that silently has nothing in it.
  if (field.distinctFrom) {
    const taken = chosen[field.distinctFrom];
    const distinct = options.find((option) => option.value !== taken);
    if (distinct) return distinct.value;
  }

  return options[0]?.value ?? '';
}
