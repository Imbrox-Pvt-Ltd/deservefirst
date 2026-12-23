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

import { instantFromStoreTime, storefrontPaths, storePaths } from '@deservefirst/contracts';
import {
  Badge, BlockStack, Card, Layout, Page, RichTextEditor, TextField, useTranslate,
} from '@deservefirst/ui';

import {
  duplicatePage, readPageTranslations, restorePageRevision, savePageTranslations,
} from '../app/actions/content';
import { deletePage, savePageRecord, type PageVisibilityChange } from '../app/actions/content-admin';
import {
  isBlank, listingForm, pageVisibility, plainText, REDIRECT_CHOICE_READY,
  type ContentRights, type ListingForm, type StoreClock, type VisibilityValue,
} from '../lib/content-admin';
import type { PageDto, PageSeoDto, ProductTranslationsDto } from '../lib/types';
import { ConfirmDelete } from './content/ConfirmDelete';
import { ImageChooser } from './content/ImageChooser';
import { PageHistory, type PageHistoryEntry, type PageRevisionEntry } from './content/PageHistory';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { SearchListingCard } from './content/SearchListingCard';
import { TemplateCard } from './content/TemplateCard';
import { useUnsavedGuard } from './content/use-unsaved-guard';
import { VisibilityCard } from './content/VisibilityCard';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';

interface PageForm {
  readonly title: string;
  readonly body: string;
  readonly handle: string;
  readonly templateSuffix: string;
  readonly visibility: VisibilityValue;
  readonly listing: ListingForm;
}

const formOf = (page: PageDto | null, listing: ListingForm, timeZone: string): PageForm => ({
  title: page?.title ?? '',
  body: page?.body ?? '',
  handle: page?.handle ?? '',
  templateSuffix: page?.templateSuffix ?? '',
  visibility: page ? pageVisibility(page, timeZone) : { state: 'hidden', at: '' },
  listing,
});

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
  translations,
  templates,
  clock,
  rights,
  history = [],
  revisions = [],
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
  revisions?: readonly PageRevisionEntry[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [record, setRecord] = useState(page);
  const [base, setBase] = useState(() => formOf(page, listingForm(seo), clock.timeZone));
  const [form, setForm] = useState(base);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [redirect, setRedirect] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const locked = pending || !rights.manage;
  const dirty = differs(form, base);
  const guard = useUnsavedGuard(dirty);
  const set = (patch: Partial<PageForm>) => setForm((current) => ({ ...current, ...patch }));
  const live = record?.status === 'published';

  const errorFor = (field: string): string | undefined => {
    if (!refusal?.field || refusal.conflict) return undefined;
    const named = ['publishedAt', 'scheduledAt', 'status'].includes(refusal.field)
      ? 'visibility'
      : refusal.field;
    return named === field ? refusalText(refusal) : undefined;
  };

  const settle = (saved: PageForm) => {
    guard.release();
    setRefusal(null);
    setRedirect(true);
    setBase(saved);
    setForm(saved);
  };

  const save = () => {
    if (form.title.trim() === '') {
      return setRefusal({ field: 'title', reason: 'cms.title.required' });
    }
    if ((form.visibility.state === 'visible' || form.visibility.at !== '') && isBlank(form.body)) {
      return setRefusal({ field: 'body', reason: 'cms.body.required' });
    }

    const moved = record !== null && form.handle.trim() !== base.handle;
    const patch: Record<string, unknown> = {
      ...(!record || form.title !== base.title ? { title: form.title.trim() } : {}),
      ...(!record || form.body !== base.body ? { body: form.body } : {}),
      ...(record ? (moved ? { handle: form.handle.trim() } : {}) : form.handle.trim() ? { handle: form.handle.trim() } : {}),
      ...(form.templateSuffix !== base.templateSuffix ? { templateSuffix: form.templateSuffix || null } : {}),
      ...(REDIRECT_CHOICE_READY && moved && live ? { createRedirect: redirect } : {}),
    };

    startTransition(async () => {
      const result = await savePageRecord(
        handle,
        record ? { id: record.id, version: record.version } : null,
        patch,
        differs(form.listing, base.listing) ? form.listing : null,
        visibilityChange(base.visibility, form.visibility, clock.timeZone),
      );
      if (result.data) setRecord(result.data);
      if (!result.ok || !result.data) return setRefusal(result);

      setRemoved(result.data.removedFromBody ?? []);
      settle(formOf(result.data, form.listing, clock.timeZone));
      if (!page) router.replace(storePaths.page(handle, result.data.id));
      else router.refresh();
    });
  };

  const duplicate = () =>
    guard.leave(() =>
      startTransition(async () => {
        const result = await duplicatePage(handle, record!.id);
        if (!result.ok || !result.data) return setRefusal(result);
        guard.release();
        router.push(storePaths.page(handle, result.data.id));
      }),
    );

  const restore = (revisionId: string) =>
    guard.leave(() =>
      startTransition(async () => {
        const result = await restorePageRevision(handle, record!.id, revisionId);
        if (!result.ok || !result.data) return setRefusal(result);
        setRecord(result.data);
        settle(formOf(result.data, base.listing, clock.timeZone));
        router.refresh();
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
      backAction={{ content: t('pages.title'), url: storePaths.pages(handle) }}
      secondaryActions={
        record
          ? [
              ...(live && page?.previewUrl
                ? [{ content: t('page.viewOnStore'), url: page.previewUrl, external: true }]
                : []),
              ...(live
                ? []
                : [{
                    content: t(dirty ? 'cms.preview.saved' : 'cms.preview'),
                    url: `${storePaths.page(handle, record.id)}/preview`,
                    external: true,
                  }]),
              ...(rights.manage
                ? [
                    { content: t('page.duplicate'), onAction: duplicate, disabled: pending },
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
        removed={removed}
        readOnly={!rights.manage}
        onSave={save}
        onDiscard={() => {
          setForm(base);
          setRefusal(null);
          setRedirect(true);
        }}
        onReload={() => {
          guard.release();
          window.location.reload();
        }}
      >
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
                    renderImagePicker={({ onSelect, onClose }) => (
                      <ImageChooser handle={handle} onSelect={onSelect} onClose={onClose} />
                    )}
                  />
                </BlockStack>
              </Card>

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

              {translations ? (
                <TranslationsEditorPanel
                  translations={translations}
                  emptyKey="page.translations.none"
                  readOnly={!rights.manage}
                  labelFor={(field) => t(`page.field.${field}`)}
                  read={(locale) => readPageTranslations(record!.id, locale)}
                  save={(locale, values) => savePageTranslations(handle, record!.id, locale, values)}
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
                  revisions={revisions}
                  history={history}
                  clock={clock}
                  pending={pending}
                  onRestore={rights.manage ? restore : undefined}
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
        run={() => deletePage(handle, record!.id)}
        onClose={() => setDeleting(false)}
        onDone={() => {
          guard.release();
          router.push(storePaths.pages(handle));
        }}
      />
      {guard.dialog}
    </Page>
  );
}
