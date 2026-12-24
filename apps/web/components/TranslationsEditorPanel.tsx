'use client';

/**
 * Web · components/TranslationsEditorPanel.tsx
 * A record in the store's other languages, for any entity that has them.
 *
 * **B53-005**, and the same argument `SeoEditorPanel` made one capability over:
 * products got this panel inline in `ProductDetail` in Batch 52, and
 * collections, pages and articles need exactly it. Four copies would be four
 * places for "a blank clears" and "needs review is a stored fact" to drift
 * apart — and the drift is invisible until a merchant clears a field and finds
 * a blank title on their storefront.
 *
 * Three states, and the middle one is the reason this panel exists at all: the
 * store's real languages when it has more than one, an honest sentence pointing
 * at Settings when it does not, and nothing at all when the read failed —
 * because "this store publishes in one language" and "we could not ask" are
 * different facts, and only one of them is about the store.
 * Layer: web.
 */

import {
  BlockStack,
  Button,
  Card,
  InlineStack,
  Link,
  RichTextEditor,
  Text,
  TextField,
  TranslationsPanel,
  useTranslate,
} from '@deservefirst/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { ProductTranslationsDto } from '../lib/types';
import type { ActionResult } from '../app/actions/products';
import { ImageChooser } from './content/ImageChooser';
import { chooseVideo } from './content/VideoChooser';
import { useLanguageName } from './LanguageNames';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface TranslationsEditorPanelProps {
  readonly translations: ProductTranslationsDto;
  /** Reads another language — a switch is a question for the API, not a filter. */
  read(locale: string): Promise<ActionResult<ProductTranslationsDto>>;
  save(
    locale: string,
    values: Record<string, string>,
    /** What was read, so that a change somebody else made meanwhile is not written over. */
    revisions?: Record<string, string>,
  ): Promise<ActionResult<ProductTranslationsDto> & { readonly field?: string }>;
  /** Renders a field's label; the entity decides what its own fields are called. */
  labelFor(field: string): string;
  /**
   * The catalogue key for "this store publishes in one language".
   *
   * Per entity rather than one shared sentence with a `{entity}` hole: French
   * agrees its article with the noun's gender — ce produit, cette page, cet
   * article — so the interpolated version produces text no French speaker would
   * write. The panel that shipped first said "translate this product" on a page
   * and on an article, which is how this was noticed.
   */
  readonly emptyKey?: string;
  /** For somebody who may read the translations and not change them. */
  readonly readOnly?: boolean;
  /** Where languages are added, for somebody who may open it. */
  readonly languagesUrl?: string;
  /**
   * Sends only what was typed. For a record with many separate texts: sending
   * the rest back would undo somebody else's work on them, and would call every
   * one of them reviewed.
   */
  readonly changedOnly?: boolean;
  /** Changes when the record was saved, and its texts have to be asked for again. */
  readonly revision?: number;
  /** Fields one line cannot hold. The rest are drawn as one line. */
  readonly kindOf?: (field: string) => 'line' | 'lines' | 'rich';
  /** Said under the fields. */
  readonly children?: ReactNode;
}

const textsOf = (translations: ProductTranslationsDto): Record<string, string> =>
  Object.fromEntries(translations.entries.map((entry) => [entry.field, entry.value]));

export function TranslationsEditorPanel({
  translations,
  read,
  save,
  labelFor,
  emptyKey = 'product.translations.none',
  readOnly = false,
  languagesUrl,
  changedOnly = false,
  revision,
  kindOf,
  children,
}: TranslationsEditorPanelProps) {
  const t = useTranslate();
  const languageName = useLanguageName();
  const [languages, setLanguages] = useState(translations);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(translations.entries.map((entry) => [entry.field, entry.value])),
  );
  const [saved, setSaved] = useState<Record<string, string>>(() =>
    Object.fromEntries(translations.entries.map((entry) => [entry.field, entry.value])),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  const [note, setNote] = useState<string | null>(null);
  /** The fields on the screen are not the record's any more. */
  const [stale, setStale] = useState(false);

  const dirty = languages.entries.some(
    (entry) => (values[entry.field] ?? '') !== (saved[entry.field] ?? ''),
  );
  /** Typing left behind in another language, put back when it is chosen again. */
  const [waiting, setWaiting] = useState<Readonly<Record<string, Record<string, string>>>>({});
  useUnsavedChanges(dirty || Object.keys(waiting).length > 0);

  /** From the response every time: what was STORED is what the panel shows next. */
  const adopt = (next: ProductTranslationsDto, typed: Record<string, string> = {}) => {
    setLanguages(next);
    const stored = Object.fromEntries(next.entries.map((entry) => [entry.field, entry.value]));
    setValues({ ...stored, ...typed });
    setSaved(stored);
  };

  /**
   * A refusal in the merchant's own language (§4.9.4 / §9.24).
   *
   * `reason` is a catalogue key and `params` its values; the English `error` is
   * the fallback for a refusal that has not been migrated, and is what a log
   * wants either way.
   */
  const explain = (result: ActionResult<ProductTranslationsDto>) =>
    result.reason
      ? t(result.reason, result.params)
      : (result.error ?? t('product.translations.failed'));

  const switchLocale = (next: string) =>
    startTransition(async () => {
      setError(null);
      setNote(null);
      const result = await read(next);
      if (!result.ok || !result.data) {
        setError(explain(result));
        return;
      }
      const { [next]: typed, ...others } = waiting;
      setWaiting(dirty && languages.locale ? { ...others, [languages.locale]: values } : others);
      adopt(result.data, typed);
    });

  /** What is being typed, as it is when an answer arrives and not when it was asked for. */
  const typing = useRef({ values, saved });
  typing.current = { values, saved };

  /** The record's texts as they are now, with everything typed into those still there. */
  const reload = () =>
    startTransition(async () => {
      setError(null);
      const result = await read(languages.locale ?? '');
      if (!result.ok || !result.data) {
        setStale(true);
        setError(explain(result));
        return;
      }
      const now = typing.current;
      const kept = result.data.entries
        .filter(({ field }) => field in now.values && now.values[field] !== (now.saved[field] ?? ''))
        .map(({ field }) => [field, now.values[field]!] as const);
      setStale(false);
      adopt(result.data, Object.fromEntries(kept));
    });

  const shown = useRef(revision);
  useEffect(() => {
    if (shown.current === revision) return;
    shown.current = revision;
    if (languages.locale) reload();
  });

  const commit = () =>
    startTransition(async () => {
      setError(null);
      setNote(null);
      if (!languages.locale) return;

      const sent = languages.entries.filter(
        ({ field }) => !changedOnly || (values[field] ?? '') !== (saved[field] ?? ''),
      );
      const revisions = sent.flatMap(({ field, revision: was }) => (was ? [[field, was] as const] : []));
      const result = await save(
        languages.locale,
        Object.fromEntries(sent.map(({ field }) => [field, values[field] ?? ''])),
        revisions.length > 0 ? Object.fromEntries(revisions) : undefined,
      );
      if (!result.ok || !result.data) {
        // A field the record no longer has: somebody else saved it meanwhile.
        const moved = result.conflict || result.reason === 'translation.field.notTranslatable';
        setStale(Boolean(moved));
        const field = result.field?.replace(/^values\./, '');
        const named = field && languages.entries.some((entry) => entry.field === field);
        setError(
          moved
            ? t('translation.stale')
            : named
              ? t('translation.refused', { field: labelFor(field), reason: explain(result) })
              : explain(result),
        );
        return;
      }
      setStale(false);
      adopt(result.data);

      /**
       * A renamed BLOG says what happened to the addresses underneath it
       * (**B62-004**).
       *
       * A blog's handle is the first segment of every post URL in it, so a
       * rename writes one redirect per live post. The merchant is told how
       * many — and, when one could not be written because a rule of their own
       * already claimed that address, how many of those, because their rule
       * wins and their old link now goes where THEY chose rather than where
       * this rename would have sent it. Silence here would be the
       * half-success this was built to avoid.
       */
      const fanOut = result.data.addressFanOut;
      setNote(
        fanOut
          ? fanOut.skipped.length > 0
            ? t('translation.address.fanOutPartial', {
                written: fanOut.written,
                skipped: fanOut.skipped.length,
              })
            : t('translation.address.fanOutWritten', { written: fanOut.written })
          : t('product.translations.saved'),
      );
    });

  if (languages.locale === null) {
    return (
      <Card>
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            {t('product.translations.title')}
          </Text>
          <Text as="p" tone="subdued" variant="bodySm">
            {t(emptyKey, { language: languageName(languages.locales[0] ?? '') })}
          </Text>
          {languagesUrl ? (
            <Text as="p" variant="bodySm">
              <Link url={languagesUrl}>{t('translation.addLanguage')}</Link>
            </Text>
          ) : null}
        </BlockStack>
      </Card>
    );
  }

  const type = (field: string, value: string) => setValues((current) => ({ ...current, [field]: value }));

  const inputFor = (field: string): ReactNode => {
    const kind = kindOf?.(field) ?? 'line';
    if (kind === 'line') return undefined;
    const shared = {
      label: labelFor(field),
      value: values[field] ?? '',
      disabled: readOnly,
      onChange: (value: string) => type(field, value),
    };
    return kind === 'lines' ? (
      <TextField {...shared} labelHidden multiline={4} autoComplete="off" />
    ) : (
      // One editor a language, so Undo cannot bring back another language's words.
      <RichTextEditor
        key={languages.locale}
        {...shared}
        labelHidden
        renderImagePicker={({ onSelect, onClose }) => <ImageChooser onSelect={onSelect} onClose={onClose} />}
        renderVideoPicker={chooseVideo}
      />
    );
  };

  return (
    <BlockStack gap="300">
      <TranslationsPanel
        locales={languages.translatable.map((value) => ({ value, label: languageName(value) }))}
        activeLocale={languages.locale}
        entries={languages.entries.map((entry) => ({
          field: entry.field,
          label: labelFor(entry.field),
          source: entry.source,
          rich: kindOf?.(entry.field) === 'rich',
          input: inputFor(entry.field),
          value: values[entry.field] ?? '',
          outdated: entry.outdated,
        }))}
        disabled={readOnly}
        onLocaleChange={switchLocale}
        onChange={type}
      >
        {children}
      </TranslationsPanel>

      {/* Beside the button that was pressed: the list above can be long. */}
      {error ? (
        <div role="alert">
          <InlineStack gap="200" blockAlign="center">
            <Text as="p" tone="critical" variant="bodySm">
              {error}
            </Text>
            {stale ? <Button onClick={reload}>{t('translation.reload')}</Button> : null}
          </InlineStack>
        </div>
      ) : null}

      <InlineStack gap="200" blockAlign="center">
        {readOnly ? null : (
          <Button variant="primary" loading={pending} disabled={!dirty} onClick={commit}>
            {t('product.translations.save')}
          </Button>
        )}
        {note && !dirty ? (
          <span role="status">
            <Text as="span" tone="subdued" variant="bodySm">
              {note}
            </Text>
          </span>
        ) : null}
      </InlineStack>
    </BlockStack>
  );
}
