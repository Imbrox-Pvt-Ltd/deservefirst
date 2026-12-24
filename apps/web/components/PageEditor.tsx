'use client';

/**
 * Web · components/PageEditor.tsx
 * Writing a page: the same form a post has, with what a page does not have left out.
 *
 * Content, address, listing, template and visibility are saved together.
 * Underneath, publishing and scheduling are still their own operations on the
 * service, made after the content is stored and against the version that
 * produced, so a refusal to publish never costs the words. A page nobody has
 * saved has no record: opening this form and leaving creates nothing.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { instantFromStoreTime, storefrontPaths, storePaths, wouldShowNothing } from '@deservefirst/contracts';
import {
  Badge, BlockStack, Card, Layout, Page, RichTextEditor, TextField, toast, useTranslate,
} from '@deservefirst/ui';

import { readPageTranslations } from '../app/actions/content';
import {
  deletePage, duplicatePage, restorePage, type PageVisibilityChange,
  readAfterSave, readListing, readTranslations,
} from '../app/actions/content-admin';
import {
  changedListing, contentToShow, listingForm, pageVisibility, plainText, REDIRECT_CHOICE_READY, rightsOver,
  type ContentRights, type ListingForm, type PageHistoryEntry, type SavedRevision, type StoreClock, type VisibilityValue,
} from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import { fieldForm, fieldsPatch, type FieldValues } from '../lib/custom-field-form';
import type { Part } from '../lib/part-read';
import { saveLongText } from '../lib/save-long-text';
import type { PageDto, PageSeoDto, ProductTranslationsDto } from '../lib/types';
import { useListing } from '../lib/use-listing';
import { tellForm, visibilityWords, type KeptLabels } from '../lib/kept-words';
import { ConfirmDelete } from './content/ConfirmDelete';
import { ImageChooser } from './content/ImageChooser';
import { PageHistory } from './content/PageHistory';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { SearchListingCard } from './content/SearchListingCard';
import { TemplateCard } from './content/TemplateCard';
import { useAfterSave } from './content/use-after-save';
import { contentWasEdited } from './content/use-fresh-list';
import { chooseVideo } from './content/VideoChooser';
import { VisibilityCard } from './content/VisibilityCard';
import { FieldsCard, useFieldData, type FieldData } from './custom-fields/FieldsCard';
import { useKeptForm } from './custom-fields/use-kept-form';
import { DraftOffersPlace, useDeviceDraft } from './platform/DeviceDraft';
import { useLeave } from './platform/UnsavedGuard';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import { UnreadPart } from './UnreadPart';

interface PageForm {
  readonly title: string;
  readonly body: string;
  readonly handle: string;
  readonly templateSuffix: string;
  readonly visibility: VisibilityValue;
  readonly listing: ListingForm;
  readonly fields: FieldValues;
}

const LABELS: KeptLabels<PageForm> = {
  title: 'page.field.title',
  body: 'page.field.content',
  handle: 'page.field.handle',
  templateSuffix: 'cms.template.label',
  visibility: 'page.visibility.title',
};

const formOf = (page: PageDto | null, listing: ListingForm, timeZone: string): PageForm => ({
  title: page?.title ?? '',
  body: page?.body ?? '',
  handle: page?.handle ?? '',
  templateSuffix: page?.templateSuffix ?? '',
  visibility: page ? pageVisibility(page, timeZone) : { state: 'hidden', at: '' },
  listing,
  fields: fieldForm(page?.fields),
});

const RICH = ['body'];

const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

function visibilityChange(
  before: VisibilityValue,
  next: VisibilityValue,
  timeZone: string,
): PageVisibilityChange | null {
  if (!differs(before, next)) return null;
  if (next.state === 'visible') return { kind: 'visible' };
  const at = next.at === '' ? null : instantFromStoreTime(next.at, timeZone);
  return at ? { kind: 'scheduled', at } : { kind: 'hidden' };
}

export function PageEditor({
  handle,
  page,
  seo,
  translations: givenTranslations,
  templates,
  clock,
  rights: given,
  history,
  revisions,
  fields,
  unread = [],
}: {
  handle: string;
  /** Null for a page nobody has saved yet. */
  page: PageDto | null;
  seo?: PageSeoDto | null;
  translations?: ProductTranslationsDto | null;
  templates: readonly string[];
  clock: StoreClock;
  rights: ContentRights;
  history?: readonly PageHistoryEntry[];
  revisions?: readonly SavedRevision[];
  /** The store's own fields for a page. */
  fields?: FieldData;
  /** What could not be read, and is said to be missing instead of drawn empty. */
  unread?: readonly Part[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [record, setRecord] = useState(page);
  const after = useAfterSave('pages', { previewUrl: page?.previewUrl, history, revisions }, unread);
  const [translations, setTranslations] = useState(givenTranslations);
  const [base, setBase] = useState(() => formOf(page, listingForm(seo), clock.timeZone));
  const [form, setForm] = useState(base);
  const listing = useListing(page === null, seo, (stored) => {
    setBase((current) => ({ ...current, listing: stored }));
    setForm((current) => ({ ...current, listing: stored }));
  });
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [redirect, setRedirect] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const own = useFieldData('page', fields, record?.id);
  const rights = rightsOver(
    given,
    record?.status === 'published' ? 'live' : record?.scheduledAt ? 'scheduled' : 'draft',
  );
  const locked = pending || !rights.manage;
  const dirty = differs(form, base);
  const leave = useLeave();
  const set = (patch: Partial<PageForm>) => setForm((current) => ({ ...current, ...patch }));
  const { withRestored, nameLater, ...kept } = useKeptForm(own, base, form, RICH, tellForm<PageForm>(t, LABELS, {
    visibility: (value) => visibilityWords(value, t),
  }));
  const { offer, reload, held } = useDeviceDraft<Record<string, unknown>>({
    kind: 'page',
    record: record?.id ?? null,
    ...kept,
    locked: !rights.manage,
    waiting: !listing.known || own.data === null,
    onRestore: (restored) => {
      setForm((current) => withRestored(current, restored));
      nameLater(restored);
    },
  });
  const live = record?.status === 'published';

  const errorFor = (field: string): string | undefined => {
    if (!refusal?.field || refusal.conflict) return undefined;
    const named = ['publishedAt', 'scheduledAt', 'status'].includes(refusal.field)
      ? 'visibility'
      : refusal.field;
    return named === field ? refusalText(refusal) : undefined;
  };

  const settle = (saved: PageForm) => {
    setRefusal(null);
    setRedirect(true);
    setBase(saved);
    setForm(saved);
  };

  const save = () => {
    if (form.title.trim() === '') {
      return setRefusal({ field: 'title', reason: 'cms.title.required' });
    }
    if (wouldShowNothing(contentToShow(form), record && contentToShow(base))) {
      return setRefusal({ field: 'body', reason: 'cms.body.required' });
    }

    const moved = record !== null && form.handle.trim() !== base.handle;
    const patch: Record<string, unknown> = {
      ...(!record || form.title !== base.title ? { title: form.title.trim() } : {}),
      ...(!record || form.body !== base.body ? { body: form.body } : {}),
      ...(record ? (moved ? { handle: form.handle.trim() } : {}) : form.handle.trim() ? { handle: form.handle.trim() } : {}),
      ...(form.templateSuffix !== base.templateSuffix ? { templateSuffix: form.templateSuffix || null } : {}),
      ...fieldsPatch(record ? base.fields : {}, form.fields),
      ...(REDIRECT_CHOICE_READY && moved && live ? { createRedirect: redirect } : {}),
    };

    startTransition(async () => {
      const result = await attempt(() => saveLongText(
        handle,
        'page',
        record ? { id: record.id, version: record.version } : null,
        patch,
        changedListing(form.listing, base.listing),
        visibilityChange(base.visibility, form.visibility, clock.timeZone),
      ), !record);
      if (result.data) setRecord(result.data);
      if (!result.ok || !result.data) return setRefusal(result);

      setRemoved(result.data.removedFromBody ?? []);
      own.saved(result.data.id);
      toast(t('cms.saved.page'));
      settle(formOf(result.data, form.listing, clock.timeZone));
      contentWasEdited();
      // Still pending until the saved page's own screen is there, so nothing is typed into this one.
      if (!record) return startTransition(() => router.replace(storePaths.page(handle, result.data!.id)));
      const shows = result.data.status === 'published';
      if (!shows) after.dropLink();
      void after.refresh(record.id, shows && (!live || moved));
    });
  };

  const duplicate = () =>
    leave(() =>
      startTransition(async () => {
        const result = await attempt(() => duplicatePage(record!.id), true);
        if (!result.ok || !result.data) return setRefusal({ ...result, again: duplicate });
        contentWasEdited();
        toast(t('cms.duplicated.page'));
        router.push(storePaths.page(handle, result.data.id));
      }),
    );

  const restore = (revisionId: string) =>
    leave(() =>
      startTransition(async () => {
        const result = await attempt(() => restorePage(record!.id, revisionId));
        if (!result.ok || !result.data) {
          return setRefusal({ ...result, again: () => restore(revisionId) });
        }
        setRecord(result.data);
        settle(formOf(result.data, base.listing, clock.timeZone));
        contentWasEdited();
        void after.refresh(record!.id, false);
        void own.restored(record!.id, result.data.fieldsKept);
      }),
    );

  return (
    <Page
      title={record ? record.title || t('page.untitled') : t('pages.add')}
      titleMetadata={
        <Badge tone={live ? 'success' : 'info'}>
          {t(`page.visibility.${live ? 'visible' : 'hidden'}`)}
        </Badge>
      }
      backAction={{
        content: t('pages.title'),
        onAction: () => leave(() => router.push(storePaths.pages(handle))),
      }}
      secondaryActions={
        record
          ? [
              ...(live && after.shown.previewUrl
                ? [{ content: t('page.viewOnStore'), url: after.shown.previewUrl, external: true }]
                : []),
              ...(live
                ? []
                : [{
                    content: t(dirty ? 'cms.preview.saved' : 'cms.preview'),
                    url: `${storePaths.page(handle, record.id)}/preview`,
                    external: true,
                  }]),
            ]
          : []
      }
      moreActions={
        record
          ? [
              ...(given.manage
                ? [{ content: t('page.duplicate'), onAction: duplicate, disabled: pending }]
                : []),
              ...(rights.manage
                ? [
                    { content: t('cms.page.delete'), destructive: true, onAction: () => setDeleting(true), disabled: pending },
                  ]
                : []),
            ]
          : []
      }
    >
      <SaveFrame
        dirty={dirty}
        saving={pending}
        refusal={refusal}
        outOfDate={after.outOfDate}
        removed={removed}
        readOnly={!rights.manage}
        locked={rights.locked}
        onSave={save}
        onDiscard={() => {
          setForm(base);
          setRefusal(null);
          setRedirect(true);
        }}
        onReload={reload}
      >
        {offer}
        <DraftOffersPlace />
        <Layout>
          <Layout.Section>
            <BlockStack gap="400">
              <Card>
                <BlockStack gap="400">
                  <TextField
                    label={t('page.field.title')}
                    value={form.title}
                    maxLength={255}
                    autoComplete="off"
                    disabled={locked}
                    onChange={(title) => set({ title })}
                    error={errorFor('title')}
                  />
                  <RichTextEditor
                    label={t('page.field.content')}
                    value={form.body}
                    disabled={locked}
                    onChange={(body) => set({ body })}
                    error={errorFor('body')}
                    renderVideoPicker={chooseVideo}
                    renderImagePicker={({ onSelect, onClose }) => (
                      <ImageChooser onSelect={onSelect} onClose={onClose} />
                    )}
                  />
                </BlockStack>
              </Card>

              {listing.known ? (
                <SearchListingCard
                  value={form.listing}
                  onChange={(listing) => set({ listing })}
                  address={form.handle}
                  onAddress={(next) => set({ handle: next })}
                  savedAddress={record ? base.handle : ''}
                  wasLive={live}
                  path={storefrontPaths.page('')}
                  fallbackTitle={form.title}
                  fallbackDescription={plainText(form.body)}
                  descriptionAdvice={160}
                  redirects={[{ labelKey: 'cms.redirect.one', checked: redirect, onChange: setRedirect }]}
                  disabled={locked}
                  readOnly={!rights.manage}
                  errorFor={errorFor}
                />
              ) : (
                <UnreadPart title={t('page.seo.title')} kept={held} read={() => readListing('pages', record!.id)} onRead={listing.take} />
              )}

              <FieldsCard
                handle={handle}
                fields={own}
                held={held}
                mayDefine={given.define}
                value={form.fields}
                disabled={locked}
                onChange={(fields) => set({ fields })}
                errorFor={errorFor}
              />

              {translations ? (
                <TranslationsEditorPanel
                  translations={translations}
                  kindOf={(field) => (field === 'body' ? 'rich' : 'line')}
                  keep={record ? `page:${record.id}` : undefined}
                  revision={record?.version}
                  emptyKey="page.translations.none"
                  readOnly={!rights.manage}
                  labelFor={(field) => t(`page.field.${field}`)}
                  read={(locale) => attempt(() => readPageTranslations(record!.id, locale))}
                  save={(locale, values, revisions) => attempt(() => saveLongText(handle, 'translations', 'pages', record!.id, locale, values, revisions))}
                />
              ) : unread.includes('translations') && record ? (
                <UnreadPart
                  title={t('product.translations.title')}
                  keep={`page:${record.id}`}
                  read={() => readTranslations('pages', record.id)}
                  onRead={setTranslations}
                />
              ) : null}
            </BlockStack>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <BlockStack gap="400">
              <VisibilityCard
                allowPast={false}
                words="page.visibility"
                value={form.visibility}
                onChange={(visibility) => set({ visibility })}
                clock={clock}
                disabled={locked || !rights.publish}
                error={errorFor('visibility')}
              />
              <TemplateCard
                value={form.templateSuffix}
                onChange={(templateSuffix) => set({ templateSuffix })}
                options={templates}
                disabled={locked}
                error={errorFor('templateSuffix')}
              />
              {record ? (
                <PageHistory
                  page={record}
                  revisions={after.shown.revisions ?? []}
                  history={after.shown.history ?? []}
                  missing={after.missing}
                  read={() => readAfterSave('pages', record.id, false)}
                  onRead={after.take}
                  clock={clock}
                  pending={pending}
                  onRestore={rights.manage ? restore : undefined}
                  fieldLines={(version) => own.lines(version.fields)}
                />
              ) : null}
            </BlockStack>
          </Layout.Section>
        </Layout>
      </SaveFrame>

      <ConfirmDelete
        open={deleting}
        title={t('cms.page.delete.title', { title: record?.title ?? '' })}
        body={t('cms.page.delete.body')}
        linked={{ target: 'page', id: record?.id }}
        run={() => deletePage(record!.id)}
        onClose={() => setDeleting(false)}
        onDone={() => {
          toast(t('cms.deleted.page'));
          router.push(storePaths.pages(handle));
        }}
      />
    </Page>
  );
}
