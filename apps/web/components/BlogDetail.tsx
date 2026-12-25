'use client';

/**
 * Web · components/BlogDetail.tsx
 * One blog: its name, its address, who may comment, and how it is drawn.
 *
 * Used for a blog nobody has saved yet as well, so adding one and editing one
 * are the same form. Moving the address moves every post under it, so the form
 * says what happens to the old ones. A blog that still has posts cannot be
 * deleted until they are moved: the refusal says how many, and offers where to.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { storefrontPaths, storePaths } from '@deservefirst/contracts';
import {
  BlockStack, Card, Page, Select, Text, TextField, toast, useTranslate,
} from '@deservefirst/ui';

import { deleteBlog, readListing, readTranslations, saveBlog, saveTranslations } from '../app/actions/content-admin';
import { readBlogTranslations } from '../app/actions/content-editing';
import {
  changedListing, listingForm, REDIRECT_CHOICE_READY, type BlogRecord, type ContentRights, type ListingForm,
  rightsOver,
} from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import { fieldForm, fieldsPatch, type FieldValues } from '../lib/custom-field-form';
import { tellForm, type KeptLabels } from '../lib/kept-words';
import type { Part } from '../lib/part-read';
import type { PageSeoDto, ProductTranslationsDto } from '../lib/types';
import { useListing } from '../lib/use-listing';
import { ConfirmDelete } from './content/ConfirmDelete';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { SearchListingCard } from './content/SearchListingCard';
import { TemplateCard } from './content/TemplateCard';
import { contentWasEdited } from './content/use-fresh-list';
import { FieldsCard, useFieldData, type FieldData } from './custom-fields/FieldsCard';
import { useKeptForm } from './custom-fields/use-kept-form';
import { DraftOffersPlace, useDeviceDraft } from './platform/DeviceDraft';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import { UnreadPart } from './UnreadPart';

interface BlogForm {
  readonly title: string;
  readonly handle: string;
  readonly commentPolicy: string;
  readonly templateSuffix: string;
  readonly listing: ListingForm;
  readonly fields: FieldValues;
}

const LABELS: KeptLabels<BlogForm> = {
  title: 'blogs.field.title',
  handle: 'blogs.field.handle',
  commentPolicy: 'cms.comments.label',
  templateSuffix: 'cms.template.label',
};

/** None of a blog's own; the store's rich fields are added to it. */
const RICH: readonly string[] = [];
/** What a changed address starts from, as on a post, a page and an entry: old links keep working. */
const BOTH_REDIRECTED = { blog: true, posts: true };

const formOf = (blog: BlogRecord | null, listing: ListingForm): BlogForm => ({
  title: blog?.title ?? '',
  handle: blog?.handle ?? '',
  commentPolicy: blog?.commentPolicy ?? 'disabled',
  templateSuffix: blog?.templateSuffix ?? '',
  listing,
  fields: fieldForm(blog?.fields),
});

export function BlogDetail({
  handle,
  blog,
  seo,
  templates,
  translations: givenTranslations,
  rights: given,
  others = [],
  postCount = null,
  fields,
  unread = [],
}: {
  handle: string;
  /** Null for a blog nobody has saved yet. */
  blog: BlogRecord | null;
  seo?: PageSeoDto | null;
  templates: readonly string[];
  translations?: ProductTranslationsDto | null;
  rights: ContentRights;
  /** The store's other blogs, where this one's posts could go. */
  others?: readonly BlogRecord[];
  /** How many posts are in it, published or not. Null when that could not be read. */
  postCount?: number | null;
  /** The store's own fields for a blog. */
  fields?: FieldData;
  /** What could not be read, and is said to be missing instead of drawn empty. */
  unread?: readonly Part[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [record, setRecord] = useState(blog);
  const [base, setBase] = useState(() => formOf(blog, listingForm(seo ?? blog?.seo)));
  const [form, setForm] = useState(base);
  const [translations, setTranslations] = useState(givenTranslations);
  const listing = useListing(blog === null, seo, (stored) => {
    setBase((current) => ({ ...current, listing: stored }));
    setForm((current) => ({ ...current, listing: stored }));
  });
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [moveTo, setMoveTo] = useState('');
  const [redirects, setRedirects] = useState(BOTH_REDIRECTED);

  const own = useFieldData('blog', fields, record?.id);
  const rights = rightsOver(given, 'always');
  const locked = pending || !rights.manage;
  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  const { withRestored, nameLater, ...kept } = useKeptForm(own, base, form, RICH, tellForm<BlogForm>(t, LABELS, {
    commentPolicy: (policy: string) => t(`cms.comments.${policy}`),
  }));
  const { offer, reload, held } = useDeviceDraft<Record<string, unknown>>({
    kind: 'blog',
    record: record?.id ?? null,
    ...kept,
    locked: !rights.manage,
    waiting: !listing.known || own.data === null,
    onRestore: (restored) => {
      setForm((current) => withRestored(current, restored));
      nameLater(restored);
    },
  });
  const list = `/store/${handle}/content/blogs`;
  const set = (patch: Partial<BlogForm>) => setForm((current) => ({ ...current, ...patch }));
  const errorFor = (field: string) =>
    refusal?.field === field && !refusal.conflict ? refusalText(refusal) : undefined;

  const save = () => {
    if (form.title.trim() === '') {
      return setRefusal({ field: 'title', reason: 'cms.title.required' });
    }
    const moved = record !== null && form.handle.trim() !== base.handle;
    const patch: Record<string, unknown> = {
      ...(!record || form.title !== base.title ? { title: form.title.trim() } : {}),
      ...(record ? (moved ? { handle: form.handle.trim() } : {}) : form.handle.trim() ? { handle: form.handle.trim() } : {}),
      ...(!record || form.commentPolicy !== base.commentPolicy ? { commentPolicy: form.commentPolicy } : {}),
      ...(!record || form.templateSuffix !== base.templateSuffix
        ? { templateSuffix: form.templateSuffix || null }
        : {}),
      ...fieldsPatch(record ? base.fields : {}, form.fields),
      ...(REDIRECT_CHOICE_READY && moved
        ? { createRedirect: redirects.blog, createPostRedirects: redirects.posts }
        : {}),
    };
    const listed = changedListing(form.listing, base.listing);

    startTransition(async () => {
      const result = await attempt(() => saveBlog(
        handle,
        record ? { id: record.id, version: record.version } : null,
        patch,
        listed,
      ), !record);
      if (result.data) setRecord(result.data);
      if (!result.ok || !result.data) return setRefusal(result);

      const saved = formOf(result.data, form.listing);
      setRefusal(null);
      setRedirects(BOTH_REDIRECTED);
      setBase(saved);
      setForm(saved);
      contentWasEdited();
      toast(t('blogs.saved'));
      // Still pending until the saved blog's own screen is there, so nothing is typed into this one.
      if (!record) startTransition(() => router.replace(`${list}/${result.data!.id}`));
    });
  };

  /** The address it was read with, under the handle it has since the last save. */
  const look = record && blog?.previewUrl
    ? { content: t('cms.view'), url: new URL(storefrontPaths.blog(record.handle), blog.previewUrl).href }
    : undefined;

  return (
    <Page
      title={record ? record.title : t('cms.blogs.add')}
      backAction={{
        content: t('blogs.title'),
        url: list,
        above: { content: t('articles.title'), url: storePaths.articles(handle) },
      }}
      secondaryActions={look ? [{ ...look, external: true }] : []}
      moreActions={
        record && rights.manage
          ? [{ content: t('cms.blogs.delete'), destructive: true, disabled: pending, onAction: () => setDeleting(true) }]
          : []
      }
      aside={(
        <BlockStack gap="400">
          <Card title={t('cms.comments.label')}>
            <fieldset className="df-answers df-answers--close">
              <legend className="df-visually-hidden">{t('cms.comments.label')}</legend>
              {(['disabled', 'moderated', 'open'] as const).map((policy) => (
                <label key={policy}>
                  <input
                    type="radio"
                    name="cms-comments"
                    value={policy}
                    checked={form.commentPolicy === policy}
                    disabled={locked}
                    onChange={() => set({ commentPolicy: policy })}
                  />
                  <Text as="span">{t(`cms.comments.${policy}`)}</Text>
                </label>
              ))}
              {errorFor('commentPolicy') ? (
                <Text as="p" tone="critical" variant="bodySm">{errorFor('commentPolicy')}</Text>
              ) : null}
            </fieldset>
          </Card>
          <TemplateCard
            value={form.templateSuffix}
            onChange={(templateSuffix) => set({ templateSuffix })}
            options={templates}
            of="blog"
            preview={look}
            disabled={locked}
            error={errorFor('templateSuffix')}
          />
        </BlockStack>
      )}
    >
      <SaveFrame
        dirty={dirty}
        saving={pending}
        refusal={refusal}
        readOnly={!rights.manage}
        locked={rights.locked}
        onSave={save}
        onDiscard={() => {
          setForm(base);
          setRefusal(null);
        }}
        onReload={reload}
      >
        {offer}
        <DraftOffersPlace />
        <BlockStack gap="400">
          <Card>
            <TextField
              label={t('blogs.field.title')}
              value={form.title}
              maxLength={255}
              showCount
              autoComplete="off"
              disabled={locked}
              onChange={(title) => set({ title })}
              error={errorFor('title')}
            />
          </Card>
          {listing.known ? (
            <SearchListingCard
              value={form.listing}
              onChange={(listing) => set({ listing })}
              address={form.handle}
              onAddress={(next) => set({ handle: next })}
              savedAddress={record ? base.handle : ''}
              wasLive={record !== null}
              path={storefrontPaths.blog('')}
              fallbackTitle={form.title}
              fallbackDescription=""
              descriptionAdvice={160}
              redirectNote={
                postCount
                  ? t(postCount === 1 ? 'cms.redirect.blog.one' : 'cms.redirect.blog.many', { count: postCount })
                  : t('cms.redirect.blog')
              }
              redirects={[
                { labelKey: 'cms.redirect.one', checked: redirects.blog, onChange: (next) => setRedirects({ ...redirects, blog: next }) },
                { labelKey: 'cms.redirect.posts', checked: redirects.posts, onChange: (next) => setRedirects({ ...redirects, posts: next }) },
              ]}
              disabled={locked}
              readOnly={!rights.manage}
              errorFor={errorFor}
            />
          ) : (
            <UnreadPart title={t('page.seo.title')} kept={held} read={() => readListing('blogs', record!.id)} onRead={listing.take} />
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
              emptyKey="blog.translations.none"
              keep={record ? `blog:${record.id}` : undefined}
              readOnly={!rights.manage}
              labelFor={(field) => t(`blogs.field.${field}`)}
              read={(locale) => attempt(() => readBlogTranslations(record!.id, locale))}
              save={(locale, values, revisions) => attempt(() => saveTranslations('blogs', record!.id, locale, values, revisions))}
            />
          ) : unread.includes('translations') && record ? (
            <UnreadPart
              title={t('product.translations.title')}
              keep={`blog:${record.id}`}
              read={() => readTranslations('blogs', record.id)}
              onRead={setTranslations}
            />
          ) : null}
        </BlockStack>
      </SaveFrame>

      <ConfirmDelete
        open={deleting}
        title={t('cms.blogs.delete.title', { title: record?.title ?? '' })}
        body={t('cms.blogs.delete.body')}
        linked={{ target: 'blog', id: record?.id }}
        run={() => deleteBlog(record!.id, moveTo || undefined)}
        remedy={(refused) =>
          refused.reason?.startsWith('blog.delete.hasPost') && others.length > 0 ? (
            <Select
              label={t('cms.blogs.move')}
              value={moveTo}
              onChange={setMoveTo}
              helpText={t('cms.blogs.move.help')}
              options={[
                { value: '', label: t('cms.blogs.move.choose') },
                ...others.map((other) => ({ value: other.id, label: other.title })),
              ]}
            />
          ) : null
        }
        onClose={() => {
          setMoveTo('');
          setDeleting(false);
        }}
        onDone={() => {
          toast(t('cms.deleted.blog'));
          router.push(list);
        }}
      />
    </Page>
  );
}
