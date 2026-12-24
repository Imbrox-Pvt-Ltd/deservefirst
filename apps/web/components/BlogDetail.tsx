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

import { storefrontPaths } from '@deservefirst/contracts';
import {
  BlockStack, Card, Layout, Page, Select, TextField, useTranslate,
} from '@deservefirst/ui';

import { deleteBlog, saveBlog, saveTranslations } from '../app/actions/content-admin';
import { readBlogTranslations } from '../app/actions/content-editing';
import {
  listingForm, REDIRECT_CHOICE_READY, type BlogRecord, type ContentRights, type ListingForm,
  rightsOver,
} from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import { fieldForm, fieldsPatch, type FieldValues } from '../lib/custom-field-form';
import type { PageSeoDto, ProductTranslationsDto } from '../lib/types';
import { ConfirmDelete } from './content/ConfirmDelete';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { SearchListingCard } from './content/SearchListingCard';
import { TemplateCard } from './content/TemplateCard';
import { contentWasEdited } from './content/use-fresh-list';
import { FieldsCard, useFieldData, type FieldData } from './custom-fields/FieldsCard';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';

interface BlogForm {
  readonly title: string;
  readonly handle: string;
  readonly commentPolicy: string;
  readonly templateSuffix: string;
  readonly listing: ListingForm;
  readonly fields: FieldValues;
}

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
  translations,
  rights: given,
  others = [],
  postCount = null,
  fields,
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
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();
  const [record, setRecord] = useState(blog);
  const [base, setBase] = useState(() => formOf(blog, listingForm(seo ?? blog?.seo)));
  const [form, setForm] = useState(base);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [moveTo, setMoveTo] = useState('');
  const [redirects, setRedirects] = useState(BOTH_REDIRECTED);

  const own = useFieldData('blog', fields);
  const rights = rightsOver(given, 'always');
  const locked = pending || !rights.manage;
  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  useUnsavedChanges(dirty);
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
    const listing = JSON.stringify(form.listing) !== JSON.stringify(base.listing) ? form.listing : null;

    startTransition(async () => {
      const result = await attempt(() => saveBlog(
        handle,
        record ? { id: record.id, version: record.version } : null,
        patch,
        listing,
      ), !record);
      if (result.data) setRecord(result.data);
      if (!result.ok || !result.data) return setRefusal(result);

      const saved = formOf(result.data, form.listing);
      setRefusal(null);
      setRedirects(BOTH_REDIRECTED);
      setBase(saved);
      setForm(saved);
      contentWasEdited();
      // Still pending until the saved blog's own screen is there, so nothing is typed into this one.
      if (!record) startTransition(() => router.replace(`${list}/${result.data!.id}`));
    });
  };

  return (
    <Page
      title={record ? record.title : t('cms.blogs.add')}
      backAction={{ content: t('blogs.title'), url: list }}
      secondaryActions={
        record && rights.manage
          ? [{ content: t('cms.blogs.delete'), destructive: true, disabled: pending, onAction: () => setDeleting(true) }]
          : []
      }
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
        onReload={() => {
          // Put back first: they were just told, and pressed Reload.
          setForm(base);
          setTimeout(() => window.location.reload());
        }}
      >
        <Layout>
          <Layout.Section>
            <BlockStack gap="400">
              <Card>
                <TextField
                  label={t('blogs.field.title')}
                  value={form.title}
                  maxLength={255}
                  autoComplete="off"
                  disabled={locked}
                  onChange={(title) => set({ title })}
                  error={errorFor('title')}
                />
              </Card>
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
              <FieldsCard
                handle={handle}
                fields={own}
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
              ) : null}
            </BlockStack>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <BlockStack gap="400">
              <Card>
                <Select
                  label={t('cms.comments.label')}
                  value={form.commentPolicy}
                  disabled={locked}
                  onChange={(commentPolicy) => set({ commentPolicy })}
                  error={errorFor('commentPolicy')}
                  options={(['disabled', 'moderated', 'open'] as const).map((value) => ({
                    value,
                    label: t(`cms.comments.${value}`),
                  }))}
                />
              </Card>
              <TemplateCard
                value={form.templateSuffix}
                onChange={(templateSuffix) => set({ templateSuffix })}
                options={templates}
                disabled={locked}
                error={errorFor('templateSuffix')}
              />
            </BlockStack>
          </Layout.Section>
        </Layout>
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
          router.push(list);
        }}
      />
    </Page>
  );
}
