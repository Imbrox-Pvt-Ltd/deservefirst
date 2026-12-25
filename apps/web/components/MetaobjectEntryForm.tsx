'use client';

/**
 * Web · components/MetaobjectEntryForm.tsx
 * Writing an entry of a content type: one form, one Save, as for a post.
 *
 * There is no form for each type and there cannot be one: merchants invent the
 * types. This draws the fields a type declares, in its order, inside the same
 * frame a post has, so what somebody learned there holds here.
 *
 * Its address, listing, template and preview are only there for a type whose
 * entries have a page. The rest are still found by their handle.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

import { entryPath, entryTranslationKey, publishesPages, settingsPaths, storePaths } from '@deservefirst/contracts';
import {
  Banner, BlockStack, Card, Menu, Modal, Page, Text, TextField, toast, useTranslate,
} from '@deservefirst/ui';

import {
  duplicateEntry, readAfterSave, readEntryNames, readListing, readTranslations, restoreEntry,
} from '../app/actions/content-admin';
import { deleteEntry } from '../app/actions/content-types';
import {
  changedListing, listingForm, listingWords, plainText, postVisibility, postVisibilityPatch, rightsOver,
  type ContentRights, type ListingForm, type SavedRevision, type StoreClock, type VisibilityValue,
} from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import {
  fieldForm, fieldLines, withField,
  type EntryNames, type FieldValues,
} from '../lib/custom-field-form';
import type { FileUsageDto } from '../lib/media';
import { entryParts, namesToCome, valuePart, withEntryParts } from '../lib/entry-draft';
import type { Part } from '../lib/part-read';
import { saveLongText } from '../lib/save-long-text';
import type { BlogPostSeoDto, MetaobjectDefinitionDto, MetaobjectEntryDto, ProductTranslationsDto } from '../lib/types';
import { useListing } from '../lib/use-listing';
import { tellField, tellForm, entryStatusWords, type KeptLabels } from '../lib/kept-words';
import { ConfirmDelete } from './content/ConfirmDelete';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { SearchListingCard } from './content/SearchListingCard';
import { TemplateCard } from './content/TemplateCard';
import { useAfterSave } from './content/use-after-save';
import { contentWasEdited } from './content/use-fresh-list';
import { VersionsCard } from './content/VersionsCard';
import { EntryFieldRow } from './content-types/EntryFieldRow';
import { EntryStatusCard } from './content-types/EntryStatusCard';
import { CopyIcon } from './CopyLink';
import { UsageList, UsageRows } from './FileParts';
import { DraftOffersPlace, useDeviceDraft } from './platform/DeviceDraft';
import { useLeave } from './platform/UnsavedGuard';
import { useStoreTime } from './StoreTime';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import { UnreadPart } from './UnreadPart';

const DESCRIPTION_ADVICE = 320;
/** How a field's words are typed in another language. A list has one item a line. */
const KIND_OF_INPUT: Readonly<Record<string, 'lines' | 'rich'>> = {
  rich_text: 'rich', multi_line_text: 'lines', 'list.single_line_text': 'lines',
};

export interface MetaobjectEntryFormProps {
  readonly handle: string;
  readonly definition: MetaobjectDefinitionDto;
  /** Absent when creating. */
  readonly entry?: MetaobjectEntryDto;
  /** What this person may do. The API refuses again, whatever this says. */
  readonly rights: ContentRights;
  readonly clock: StoreClock;
  /** The full listing, when it could be read. */
  readonly seo?: BlogPostSeoDto | null;
  readonly translations?: ProductTranslationsDto | null;
  readonly templates?: readonly string[];
  readonly revisions?: readonly SavedRevision[];
  /** What could not be read, and is said to be missing instead of drawn empty. */
  readonly unread?: readonly Part[];
  readonly previewUrl?: string | null;
  /** What points at this entry. Null when it could not be read. */
  readonly usedIn?: readonly FileUsageDto[] | null;
  /** Names for what it points at. */
  readonly names?: EntryNames;
}

interface EntryForm {
  readonly values: FieldValues;
  readonly handle: string;
  readonly templateSuffix: string;
  readonly visibility: VisibilityValue;
  readonly listing: ListingForm;
}

const LABELS: KeptLabels<EntryForm> = {
  handle: 'article.field.handle',
  templateSuffix: 'cms.template.label',
  visibility: 'metaobject.status.title',
};

/** A new entry starts active for whoever may publish; the API still makes a draft of one that does not say. */
const formOf = (entry: MetaobjectEntryDto | undefined, listing: ListingForm, timeZone: string, mayPublish = false): EntryForm => ({
  values: fieldForm(entry?.values),
  handle: entry?.handle ?? '',
  templateSuffix: entry?.templateSuffix ?? '',
  visibility: entry ? postVisibility(entry, timeZone, Date.now()) : { state: mayPublish ? 'visible' : 'hidden', at: '' },
  listing,
});

const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
const byId = <T extends { readonly id: string }>(list: readonly T[]) => new Map(list.map((item) => [item.id, item]));
const NONE: readonly never[] = [];
const NO_NAMES: EntryNames = { entries: NONE, files: NONE };

export function MetaobjectEntryForm({
  handle, definition, entry, rights, clock, seo, translations: givenTranslations, templates = NONE, revisions, previewUrl,
  usedIn = null, names: given = NO_NAMES, unread = NONE,
}: MetaobjectEntryFormProps) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const moment = useStoreTime();
  const [pending, startTransition] = useTransition();

  const { settings } = definition;
  const pages = publishesPages(settings) ? entryPath(settings.address, '') : null;

  const [record, setRecord] = useState(entry);
  const after = useAfterSave('metaobjects', { previewUrl, revisions }, unread);
  const [translations, setTranslations] = useState(givenTranslations);
  const [base, setBase] = useState(() => formOf(entry, listingForm(seo), clock.timeZone, rights.publish));
  const [form, setForm] = useState(base);
  const listing = useListing(entry === undefined, pages === null ? undefined : seo, (stored) => {
    setBase((current) => ({ ...current, listing: stored }));
    setForm((current) => ({ ...current, listing: stored }));
  });
  const [names, setNames] = useState(given);
  const entryNames = useMemo(() => byId([...(names.records ?? []), ...names.entries]), [names]);
  const fileNames = useMemo(() => byId(names.files), [names]);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  /** Fields a restore left as they were. */
  const [kept, setKept] = useState<readonly string[]>([]);
  /** Published by somebody else while this person, who may not publish, was writing. */
  const [wentLive, setWentLive] = useState(false);
  /** Something put back is shown without its name until the API has said it. */
  const [unnamed, setUnnamed] = useState(false);
  const [redirect, setRedirect] = useState(true);
  /** Counts what closes the opened fields: a save, a discard, a restore. */
  const [round, setRound] = useState(0);
  const [hiding, setHiding] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const reach = record?.status !== 'published' ? 'draft' : base.visibility.state === 'visible' ? 'live' : 'scheduled';
  const may = rightsOver(rights, reach);
  const locked = pending || !may.manage;
  const dirty = useMemo(() => differs(form, base), [form, base]);
  const parts = useMemo(() => {
    const keys = definition.fields.map(({ key }) => key);
    return { base: entryParts(base, keys), form: entryParts(form, keys) };
  }, [definition.fields, base, form]);
  const rich = useMemo(
    () => definition.fields.filter(({ type }) => type === 'rich_text').map(({ key }) => valuePart(key)),
    [definition.fields],
  );
  const tellPart = tellForm<EntryForm>(t, LABELS, { visibility: (value) => entryStatusWords(value, t) });
  const { offer, reload, held } = useDeviceDraft<Record<string, unknown>>({
    kind: 'entry',
    // A new entry has no id, and its text is only right for its own type.
    record: record?.id ?? `new ${definition.id}`,
    ...parts,
    rich,
    locked: !may.manage,
    waiting: !listing.known,
    tell: (name, value) => {
      if (!name.startsWith(valuePart(''))) return tellPart(name, value);
      const key = name.slice(valuePart('').length);
      return tellField(t, definition.fields.find((field) => field.key === key), key, value, names, (iso) => moment(iso, { withTime: true }));
    },
    onRestore: (typed) => {
      setForm((current) => withEntryParts(current, typed));
      const toCome = namesToCome(definition.fields, typed, (id) => entryNames.has(id) || fileNames.has(id), t('customField.entry.nameToCome'));
      if (toCome.entries.length + toCome.files.length === 0) return;
      setUnnamed(true);
      setNames((current) => ({
        ...current, entries: [...current.entries, ...toCome.entries], files: [...current.files, ...toCome.files],
      }));
    },
  });
  const leave = useLeave();
  const set = (patch: Partial<EntryForm>) => setForm((current) => ({ ...current, ...patch }));

  const errorFor = (field: string): string | undefined => {
    if (!refusal?.field || refusal.conflict) return undefined;
    // The API names the date; the control that sets it is the visibility card.
    const named = refusal.field === 'publishedAt' || refusal.field === 'status' ? 'visibility' : refusal.field;
    return named === field ? refusalText(refusal) : undefined;
  };

  const live = record?.status === 'published' && base.visibility.state === 'visible';
  const wordsOf = (key: string | null): string => {
    const value = key === null ? undefined : form.values[key];
    return typeof value === 'string' ? plainText(value) : '';
  };
  const title = wordsOf(settings.seoTitleKey) || wordsOf(definition.displayNameKey) || record?.displayName || '';

  const readNames = async (id: string) => {
    const now = await attempt(() => readEntryNames(id));
    if (!now.data) return;
    setNames(now.data);
    setUnnamed(false);
  };

  const save = () => {
    setHiding(false);
    const { title: _title, description: _description, ...extra } = changedListing(form.listing, base.listing) ?? {};
    const moved = record !== undefined && form.handle.trim() !== base.handle;

    const patch: Record<string, unknown> = {
      ...(record ? {} : { definitionId: definition.id }),
      ...(!record || differs(form.values, base.values) ? { values: form.values } : {}),
      ...(form.handle.trim() !== base.handle ? { handle: form.handle.trim() } : {}),
      ...(form.templateSuffix === base.templateSuffix ? {} : { templateSuffix: form.templateSuffix || null }),
      ...listingWords(changedListing(form.listing, base.listing) ?? {}),
      ...postVisibilityPatch(record ? base.visibility : null, form.visibility, clock.timeZone),
      ...(moved && live ? { createRedirect: redirect } : {}),
    };

    startTransition(async () => {
      const result = await attempt(() => saveLongText(
        handle,
        'entry',
        record ? { id: record.id, version: record.version } : null,
        patch,
        Object.keys(extra).length > 0 ? extra : null,
      ));
      if (result.data) setRecord(result.data);
      if (!result.ok || !result.data) {
        if (record && result.reason?.startsWith('content.live.')) setWentLive(true);
        return setRefusal(result);
      }

      const saved = formOf(result.data, form.listing, clock.timeZone);
      setRefusal(null);
      setKept([]);
      setRound((n) => n + 1);
      setRedirect(true);
      setBase(saved);
      setForm(saved);
      contentWasEdited();
      toast(t('state.saved'));
      // Still pending until the saved entry's own screen is there, so nothing is typed into this one.
      if (!record) return startTransition(() => router.replace(storePaths.metaobjectEntry(handle, definition.type, result.data!.id)));
      const shows = saved.visibility.state === 'visible';
      if (!shows) after.dropLink();
      void after.refresh(record.id, shows && (!live || moved));
      if (unnamed) await readNames(record.id);
    });
  };

  /** It went live while they were writing: the text becomes an entry of its own, which they may go on with. */
  const keepAsDraft = () =>
    startTransition(async () => {
      const result = await attempt(() => saveLongText(handle, 'entryCopy', record!.id, {
        values: form.values,
        templateSuffix: form.templateSuffix || null,
        ...(listing.known
          ? { seo: { title: form.listing.title.trim() || null, description: form.listing.description.trim() || null } }
          : {}),
      }));
      if (!result.ok || !result.data) return setRefusal(result);
      contentWasEdited();
      setBase(form);
      startTransition(() => router.push(storePaths.metaobjectEntry(handle, definition.type, result.data!.id)));
    });

  const discard = () => {
    setForm(base);
    setRound((n) => n + 1);
    setRefusal(null);
    setRedirect(true);
  };

  const duplicate = () =>
    leave(() =>
      startTransition(async () => {
        const result = await attempt(() => duplicateEntry(record!.id, t('entryEditor.copy', { name: record!.displayName })));
        if (!result.ok || !result.data) return setRefusal({ ...result, again: duplicate });
        contentWasEdited();
        toast(t('cms.duplicated.entry'));
        router.push(storePaths.metaobjectEntry(handle, definition.type, result.data.id));
      }),
    );

  const restore = (revisionId: string) =>
    leave(() =>
      startTransition(async () => {
        const result = await attempt(() => restoreEntry(record!.id, revisionId));
        if (!result.ok || !result.data) return setRefusal({ ...result, again: () => restore(revisionId) });
        const saved = formOf(result.data, base.listing, clock.timeZone);
        setRecord(result.data);
        setRefusal(null);
        setKept(result.data.fieldsKept);
        setRound((n) => n + 1);
        setBase(saved);
        setForm(saved);
        contentWasEdited();
        void after.refresh(record!.id, false);
        // What came back may point at things this screen has no name for.
        await readNames(record!.id);
      }),
    );

  const words = {
    yes: t('customField.yes'), no: t('customField.no'), missing: t('customField.entry.gone'),
    moment: (iso: string) => moment(iso, { withTime: true }),
  };
  const linesOf = (version: SavedRevision) =>
    fieldLines(
      { ...names, definitions: definition.fields.map((field) => ({ ...field, namespace: 'values' })) },
      Object.fromEntries(Object.entries(version.fields ?? {}).map(([key, value]) => [`values.${key}`, value])),
      words,
    );
  /** What one field holds now, in a line of words. */
  const sayValue = (field: MetaobjectDefinitionDto['fields'][number]): string => {
    const value = form.values[field.key];
    if (field.type === 'rich_text' && typeof value === 'string') return plainText(value) || t('entryEditor.field.formatted');
    const [line = ''] = fieldLines(
      { ...names, definitions: [{ ...field, namespace: 'values' }] }, { [`values.${field.key}`]: value }, words,
    );
    return line.slice(field.name.length + 2);
  };

  const translated = (name: string) => definition.fields.find(({ key }) => entryTranslationKey(key) === name);
  const link = after.shown.previewUrl;
  /** Where the entry can be looked at: on the store, or as it was last saved. */
  const look = !record || pages === null
    ? undefined
    : link
      ? { content: t('cms.view'), url: link }
      : { content: t(dirty ? 'cms.preview.saved' : 'cms.preview'), url: `${storePaths.metaobjectEntry(handle, definition.type, record.id)}/preview` };

  return (
    <Page
      title={record ? record.displayName : t('page.newOfType', { name: definition.name.toLowerCase() })}
      subtitle={record && usedIn && usedIn.length > 0 ? t(usedIn.length === 1 ? 'entryEditor.references.one' : 'entryEditor.references.many', { count: usedIn.length }) : undefined}
      backAction={{
        content: t('entryEditor.entries'),
        url: storePaths.metaobjectEntries(handle, definition.type),
        above: { content: t('nav.store.metaobjects'), url: storePaths.metaobjects(handle) },
      }}
      secondaryActions={[
        ...(look ? [{ ...look, external: true }] : []),
        // Copying changes nothing readers see, so it is offered whatever this one is.
        ...(record && rights.manage ? [{ content: t('page.duplicate'), onAction: duplicate, disabled: pending }] : []),
      ]}
      moreActions={
        record && may.manage
          ? [{ content: t('metaobject.entry.delete'), icon: 'delete', destructive: true, onAction: () => setDeleting(true), disabled: pending }]
          : []
      }
      aside={(
        <BlockStack gap="400">
          <Card
            title={definition.name}
            actions={(
              <Menu
                label={t('entryEditor.type.more', { name: definition.name })}
                icon="more"
                iconOnly
                variant="tertiary"
                align="end"
                items={[
                  { content: t('entryEditor.type.open'), url: settingsPaths.metaobjectDefinition(handle, definition) },
                  { content: t('entryEditor.type.entries'), url: storePaths.metaobjectEntries(handle, definition.type) },
                ]}
              />
            )}
          >
            {definition.description ? <Text as="p" tone="subdued" variant="bodySm">{definition.description}</Text> : null}
          </Card>
          <EntryStatusCard
            settings={settings}
            value={form.visibility}
            onChange={(visibility) => set({ visibility })}
            clock={clock}
            disabled={locked || !may.publish}
            error={errorFor('visibility')}
          />

          {pages === null ? null : (
            <TemplateCard
              value={form.templateSuffix}
              onChange={(templateSuffix) => set({ templateSuffix })}
              options={templates}
              of="entry"
              preview={look}
              disabled={locked}
              error={errorFor('templateSuffix')}
            />
          )}

          {pages === null ? (
            <Card
              title={t('article.field.handle')}
              actions={<CopyIcon value={form.handle} label={t('entryEditor.handle.copy')} />}
            >
              <TextField
                label={t('article.field.handle')}
                labelHidden
                value={form.handle}
                autoComplete="off"
                disabled={locked}
                onChange={(next) => set({ handle: next.replace(/\s+/g, '-') })}
                helpText={t('entryEditor.handle.help')}
                error={errorFor('handle')}
              />
            </Card>
          ) : null}

          {record ? (
            <VersionsCard
              missing={after.missing.includes('revisions')}
              read={() => readAfterSave('metaobjects', record.id, false)}
              onRead={after.take}
              current={{ fields: base.values }}
              versions={after.shown.revisions ?? []}
              note={t('entryEditor.versions.note')}
              clock={clock}
              pending={pending}
              onRestore={may.manage ? restore : undefined}
              fieldLines={linesOf}
            />
          ) : null}
        </BlockStack>
      )}
    >
      <SaveFrame
        dirty={dirty}
        saving={pending}
        refusal={refusal}
        // Made on each draw, so it keeps what is typed after the refusal too.
        remedy={wentLive ? { content: t('entryEditor.keepAsDraft'), onAction: keepAsDraft } : undefined}
        outOfDate={after.outOfDate}
        readOnly={!may.manage}
        locked={may.locked}
        // What shows this entry loses it, so whoever hides it is told where that is.
        onSave={live && form.visibility.state === 'hidden' && usedIn?.length !== 0 ? () => setHiding(true) : save}
        onDiscard={discard}
        onReload={reload}
      >
        {offer}
        <DraftOffersPlace />
        <BlockStack gap="400">
          {kept.length > 0 ? (
            <Banner tone="warning" title={t('customField.kept.title')}>
              <Text as="p">{t('customField.kept.body', { fields: kept.join(', ') })}</Text>
            </Banner>
          ) : null}
          <Card>
            <div className="df-record">
              {definition.fields.map((field) => (
                <EntryFieldRow
                  key={field.key}
                  handle={handle}
                  name={field.name}
                  required={field.required}
                  said={sayValue(field)}
                  startsOpen={record === undefined}
                  round={round}
                  field={{
                    ...field,
                    name: field.required ? t('field.required', { label: field.name }) : field.name,
                    contentTypeId: field.contentTypeId ?? null,
                  }}
                  value={form.values[field.key]}
                  entries={entryNames}
                  files={fileNames}
                  disabled={locked}
                  error={errorFor(`values.${field.key}`)}
                  onPicked={({ entry: chosen, file }) =>
                    setNames((current) => ({
                      ...current,
                      entries: chosen ? [...current.entries, chosen] : current.entries,
                      files: file ? [...current.files, file] : current.files,
                    }))
                  }
                  onChange={(value) =>
                    setForm((current) => ({ ...current, values: withField(current.values, field.key, value) }))
                  }
                />
              ))}
            </div>
          </Card>

          {record ? (
            <Card title={t('entryEditor.references')}>
              {usedIn === null ? (
                <Text as="p">{t('metaobject.used.unread')}</Text>
              ) : usedIn.length === 0 ? (
                <Text as="p">{t('files.used.nowhere')}</Text>
              ) : (
                <UsageRows handle={handle} usedIn={usedIn} />
              )}
            </Card>
          ) : null}

          {pages === null ? null : !listing.known ? (
            <UnreadPart title={t('page.seo.title')} kept={held} read={() => readListing('metaobjects', record!.id)} onRead={listing.take} />
          ) : (
            <SearchListingCard
              value={form.listing}
              onChange={(listing) => set({ listing })}
              address={form.handle}
              onAddress={(next) => set({ handle: next })}
              savedAddress={record ? base.handle : ''}
              wasLive={live}
              path={pages}
              fallbackTitle={title}
              fallbackDescription={wordsOf(settings.seoDescriptionKey)}
              descriptionAdvice={DESCRIPTION_ADVICE}
              redirects={[{ labelKey: 'cms.redirect.one', checked: redirect, onChange: setRedirect }]}
              disabled={locked}
              readOnly={!may.manage}
              errorFor={errorFor}
            />
          )}

          {record && translations && (translations.locale === null || translations.entries.length > 0) ? (
            <TranslationsEditorPanel
              translations={translations}
              emptyKey="entryEditor.translations.none"
              readOnly={!may.manage}
              changedOnly
              keep={`entry:${record.id}`}
              revision={record.version}
              labelFor={(name) => translated(name)?.name ?? t('article.field.handle')}
              kindOf={(name) => KIND_OF_INPUT[translated(name)?.type ?? ''] ?? 'line'}
              read={(locale) => attempt(() => readTranslations('metaobjects', record.id, locale))}
              save={(locale, values, revisions) =>
                attempt(() => saveLongText(handle, 'translations', 'metaobjects', record.id, locale, values, revisions))
              }
            />
          ) : unread.includes('translations') && record ? (
            <UnreadPart
              title={t('product.translations.title')}
              keep={`entry:${record.id}`}
              read={() => readTranslations('metaobjects', record.id)}
              onRead={setTranslations}
            />
          ) : null}
        </BlockStack>
      </SaveFrame>

      <Modal
        open={hiding}
        title={t('entryEditor.hide.title')}
        onClose={() => setHiding(false)}
        primaryAction={{ content: t('entryEditor.hide.action'), onAction: save }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setHiding(false) }}
      >
        <BlockStack gap="200">
          <Text as="p">{t(usedIn === null ? 'metaobject.takeDown.unknown' : 'metaobject.takeDown.body')}</Text>
          {usedIn ? <UsageList handle={handle} usedIn={usedIn} /> : null}
        </BlockStack>
      </Modal>

      {record ? (
        <ConfirmDelete
          open={deleting}
          title={t('metaobject.entry.delete.title')}
          body={t('metaobject.entry.delete.body')}
          run={() => deleteEntry(record.id)}
          onClose={() => setDeleting(false)}
          onDone={() => router.push(storePaths.metaobjectEntries(handle, definition.type))}
        />
      ) : null}
    </Page>
  );
}
