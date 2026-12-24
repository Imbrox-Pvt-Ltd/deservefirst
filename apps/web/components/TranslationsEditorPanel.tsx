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
 *
 * What is typed and not saved stays typed when another language is chosen, and
 * each language is kept on the device by itself (`DeviceDraft.tsx`).
 * Layer: web.
 */

import { isRichTextBlank } from '@deservefirst/contracts';
import {
  Banner,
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
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { ProductTranslationsDto } from '../lib/types';
import type { ActionResult } from '../app/actions/products';
import { ImageChooser } from './content/ImageChooser';
import { chooseVideo } from './content/VideoChooser';
import { useLanguageName } from './LanguageNames';
import { AtOffersPlace, useDeviceDraft, useKeptRecords } from './platform/DeviceDraft';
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
  /**
   * What these are translations of, as `post:<id>`: text that is typed and not
   * saved is kept on the device under it. Without one, leaving is only asked about.
   */
  readonly keep?: string;
  /** Said under the fields. */
  readonly children?: ReactNode;
}

type Texts = Readonly<Record<string, string>>;

const textsOf = (translations: ProductTranslationsDto): Texts =>
  Object.fromEntries(translations.entries.map((entry) => [entry.field, entry.value]));

/** One language as it is being typed: the texts, what each was, and which text that was. */
interface Typing {
  readonly values: Texts;
  readonly saved: Texts;
  readonly entries: ProductTranslationsDto['entries'];
}

const isUnsaved = ({ values, saved, entries }: Typing): boolean =>
  entries.some(({ field }) => (values[field] ?? '') !== (saved[field] ?? ''));

/**
 * What was typed, put on the texts as they are stored now.
 *
 * A text somebody else saved meanwhile keeps the mark of the one it was typed
 * over, so that saving it is refused and said, not done. `seen` is for a person
 * who was told and asked for the current version.
 */
function typedOver(next: ProductTranslationsDto, typed: Typing | undefined, seen = false): Typing {
  const stored = textsOf(next);
  const values: Record<string, string> = { ...stored };
  const saved: Record<string, string> = { ...stored };
  const entries = next.entries.map((entry) => {
    const { field } = entry;
    const text = typed?.values[field];
    const was = typed?.saved[field] ?? '';
    if (text === undefined || text === was) return entry;
    values[field] = text;
    const revision = typed?.entries.find((other) => other.field === field)?.revision;
    if (seen || !revision || was === stored[field]) return entry;
    saved[field] = was;
    return { ...entry, revision };
  });
  return { values, saved, entries };
}

/** Keeps one language's typing on the device, and offers it while that language is shown. */
function KeptTranslation({ keep, locale, language, typing, rich, locked, shown, labelFor, onRestore }: {
  readonly keep: string;
  readonly locale: string;
  readonly language: string;
  readonly typing: Typing;
  readonly rich: readonly string[];
  readonly locked: boolean;
  readonly shown: boolean;
  readonly labelFor: (field: string) => string;
  readonly onRestore: (texts: Partial<Texts>) => void;
}) {
  const { offer } = useDeviceDraft<Texts>({
    kind: 'translation', record: `${keep}:${locale}`, base: typing.saved, form: typing.values, rich, locked, language, onRestore,
    tell: (name, value) => ({ label: labelFor(name), text: String(value ?? '') }),
  });
  return shown && offer ? <AtOffersPlace>{offer}</AtOffersPlace> : null;
}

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
  keep,
  children,
}: TranslationsEditorPanelProps) {
  const t = useTranslate();
  const languageName = useLanguageName();
  const [languages, setLanguages] = useState(translations);
  /**
   * Every language opened here, under its own name. The ref is what was typed
   * last, drawn or not: a key may be pressed after an answer has arrived and
   * before it is on the screen, and it belongs to the language it was typed in.
   */
  const [pages, setPages] = useState<Readonly<Record<string, Typing>>>(() =>
    translations.locale ? { [translations.locale]: typedOver(translations, undefined) } : {});
  const latest = useRef(pages);
  const turn = (locale: string, page: Typing) => {
    latest.current = { ...latest.current, [locale]: page };
    setPages(latest.current);
  };
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  const [note, setNote] = useState<string | null>(null);
  /** Texts typed here that somebody else has saved another version of. */
  const [replaces, setReplaces] = useState<readonly string[]>([]);
  /** The fields on the screen are not the record's any more. */
  const [stale, setStale] = useState(false);

  const { locale } = languages;
  const page = locale === null ? undefined : pages[locale];
  const dirty = page !== undefined && isUnsaved(page);
  useUnsavedChanges(Object.values(pages).some(isUnsaved));

  /** From the response every time: what was STORED is what the panel shows next. */
  const adopt = (asked: string, next: ProductTranslationsDto, typed?: Typing, seen?: boolean) => {
    turn(asked, typedOver(next, typed, seen));
    setLanguages((current) => (current.locale === asked ? next : current));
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
      setReplaces([]);
      turn(next, typedOver(result.data, latest.current[next]));
      setLanguages(result.data);
    });

  /** The record's texts as they are now, with everything typed into those still there. */
  const reload = (seen: boolean) =>
    startTransition(async () => {
      setError(null);
      if (locale === null) return;
      const result = await read(locale);
      if (!result.ok || !result.data) {
        setStale(true);
        setError(explain(result));
        return;
      }
      const typed = latest.current[locale];
      const both = typedOver(result.data, typed).entries
        .filter(({ revision }, at) => revision !== result.data!.entries[at]!.revision)
        .map(({ field }) => labelFor(field));
      setStale(false);
      adopt(locale, result.data, typed, seen);
      setReplaces(seen ? both : []);
    });

  const shown = useRef(revision);
  useEffect(() => {
    if (shown.current === revision) return;
    shown.current = revision;
    if (locale) reload(false);
  });

  const commit = () =>
    startTransition(async () => {
      setError(null);
      setNote(null);
      const now = locale === null ? undefined : latest.current[locale];
      if (locale === null || !now) return;

      const { values, saved, entries } = now;
      const sent = entries.filter(
        ({ field }) => !changedOnly || (values[field] ?? '') !== (saved[field] ?? ''),
      );
      const revisions = sent.flatMap(({ field, revision: was }) => (was ? [[field, was] as const] : []));
      const result = await save(
        locale,
        Object.fromEntries(sent.map(({ field }) => [field, values[field] ?? ''])),
        revisions.length > 0 ? Object.fromEntries(revisions) : undefined,
      );
      if (!result.ok || !result.data) {
        // A field the record no longer has: somebody else saved it meanwhile.
        const moved = result.conflict || result.reason === 'translation.field.notTranslatable';
        setStale(Boolean(moved));
        const field = result.field?.replace(/^values\./, '');
        const named = field && entries.some((entry) => entry.field === field);
        setError(
          moved
            ? t('translation.stale')
            : named
              ? t('translation.refused', { field: labelFor(field), reason: explain(result) })
              : explain(result),
        );
        return;
      }
      // The answer is what is stored now. Words that are not in it were not saved, whatever it calls itself.
      const stored = textsOf(result.data);
      if (sent.some(({ field }) => !isRichTextBlank(values[field] ?? '') && !stored[field])) {
        return setError(t('product.translations.failed'));
      }
      setStale(false);
      // Typed while it was being saved: that is not stored yet.
      const typed = latest.current[locale]?.values ?? values;
      setReplaces([]);
      adopt(locale, result.data, { values: typed, saved: values, entries: result.data.entries }, true);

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

  const fields = languages.entries.map(({ field }) => field).filter((field) => kindOf?.(field) === 'rich').join();
  const rich = useMemo(() => (fields ? fields.split(',') : []), [fields]);
  const others = useKeptRecords(
    'translation',
    keep ? languages.translatable.filter((other) => other !== locale && !(pages[other] && isUnsaved(pages[other]))).map((other) => `${keep}:${other}`) : [],
    locale ?? '',
  ).map((record) => record.slice(`${keep}:`.length));

  if (locale === null || !page) {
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

  const typeIn = (typedIn: string, texts: Partial<Texts>) => {
    const now = latest.current[typedIn];
    if (now) turn(typedIn, { ...now, values: { ...now.values, ...(texts as Texts) } });
  };
  const type = (field: string, value: string) => typeIn(locale, { [field]: value });

  const inputFor = (field: string): ReactNode => {
    const kind = kindOf?.(field) ?? 'line';
    if (kind === 'line') return undefined;
    const shared = {
      label: labelFor(field),
      value: page.values[field] ?? '',
      disabled: readOnly,
      onChange: (value: string) => type(field, value),
    };
    return kind === 'lines' ? (
      <TextField {...shared} labelHidden multiline={4} autoComplete="off" />
    ) : (
      // One editor a language, so Undo cannot bring back another language's words.
      <RichTextEditor
        key={locale}
        {...shared}
        labelHidden
        renderImagePicker={({ onSelect, onClose }) => <ImageChooser onSelect={onSelect} onClose={onClose} />}
        renderVideoPicker={chooseVideo}
      />
    );
  };

  return (
    <BlockStack gap="300">
      {keep
        ? Object.entries(pages).map(([each, now]) => (
            <KeptTranslation
              key={each}
              keep={keep}
              locale={each}
              language={languageName(each)}
              typing={now}
              rich={rich}
              locked={readOnly}
              shown={each === locale}
              labelFor={labelFor}
              onRestore={(texts) => typeIn(each, texts)}
            />
          ))
        : null}
      {others.length > 0 ? (
        <AtOffersPlace>
          <Banner tone="info" title={t('unsaved.device.languages')}>
            <InlineStack gap="200">
              {others.map((other) => (
                <Button key={other} size="slim" disabled={pending} onClick={() => switchLocale(other)}>
                  {languageName(other)}
                </Button>
              ))}
            </InlineStack>
          </Banner>
        </AtOffersPlace>
      ) : null}
      <TranslationsPanel
        locales={languages.translatable.map((value) => ({ value, label: languageName(value) }))}
        activeLocale={locale}
        entries={languages.entries.map((entry) => ({
          field: entry.field,
          label: labelFor(entry.field),
          source: entry.source,
          rich: kindOf?.(entry.field) === 'rich',
          input: inputFor(entry.field),
          value: page.values[entry.field] ?? '',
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
            {stale ? <Button onClick={() => reload(true)}>{t('translation.reload')}</Button> : null}
          </InlineStack>
        </div>
      ) : null}

      {replaces.length > 0 ? (
        <div role="alert">
          <Text as="p" tone="caution" variant="bodySm">
            {t('translation.replaces', { fields: replaces.join(', ') })}
          </Text>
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
