'use client';

/**
 * Web · components/BlogPostEditor.tsx
 * Writing a post: one form, one Save.
 *
 * Everything about the post is in one form because a writer decides it all at
 * once, and because Discard has to mean all of it. Only what changed is sent:
 * a save that repeated an untouched date would move it, and one that repeated
 * an untouched body would run it through the sanitiser for nothing.
 *
 * Scheduling is not a third status. A scheduled post is `published` with a date
 * in the future, and a reader cannot see it, so it says Hidden with the date
 * beside it. A post that has never been saved has no record: opening this form
 * and leaving creates nothing.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

import { isRichTextBlank, storefrontPaths, storePaths, wouldShowNothing } from '@deservefirst/contracts';
import {
  Badge, BlockStack, Box, Button, Card, InlineStack, Link, Layout, Modal, Page, RichTextEditor, Select,
  Text, TextField, useTranslate,
} from '@deservefirst/ui';

import {
  deletePost, duplicatePost, restorePost, saveBlog,
  readAfterSave, readListing, readTranslations,
} from '../app/actions/content-admin';
import { readArticleTranslations } from '../app/actions/content-editing';
import {
  changedListing, contentToShow, listingForm, listingWords, plainText, postVisibility, postVisibilityPatch, REDIRECT_CHOICE_READY, rightsOver,
  type BlogRecord, type ContentRights, type ListingForm, type PostAuthor, type PostImage, type PostRecord,
  type SavedRevision,
  type StoreClock, type VisibilityValue,
} from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import { fieldForm, fieldsPatch, type FieldValues } from '../lib/custom-field-form';
import type { Part } from '../lib/part-read';
import { saveLongText } from '../lib/save-long-text';
import type { BlogPostSeoDto, ProductTranslationsDto } from '../lib/types';
import { useListing } from '../lib/use-listing';
import { tellForm, visibilityWords, type KeptLabels } from '../lib/kept-words';
import { ConfirmDelete } from './content/ConfirmDelete';
import { ImageChooser } from './content/ImageChooser';
import { SaveFrame, useRefusalText, type Refusal } from './content/SaveFrame';
import { SearchListingCard } from './content/SearchListingCard';
import { TagsField } from './content/TagsField';
import { TemplateCard } from './content/TemplateCard';
import { VersionsCard } from './content/VersionsCard';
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

const TITLE_MAX = 255;
const DESCRIPTION_ADVICE = 320;
const NEW_BLOG = '+new';
const RICH = ['body', 'excerpt'];

interface PostForm {
  readonly title: string;
  readonly body: string;
  readonly excerpt: string;
  readonly handle: string;
  readonly blogId: string;
  readonly authorUserId: string;
  readonly tags: readonly string[];
  readonly image: PostImage | null;
  readonly templateSuffix: string;
  readonly visibility: VisibilityValue;
  readonly listing: ListingForm;
  readonly fields: FieldValues;
}

function formOf(
  post: PostRecord | null,
  listing: ListingForm,
  timeZone: string,
  defaults: { readonly blogId: string; readonly authorUserId: string },
): PostForm {
  return {
    title: post?.title ?? '',
    body: post?.body ?? '',
    excerpt: post?.excerpt ?? '',
    handle: post?.handle ?? '',
    blogId: post?.blogId ?? defaults.blogId,
    authorUserId: post ? (post.authorUserId ?? '') : defaults.authorUserId,
    tags: post?.tags ?? [],
    image: post?.image ?? null,
    templateSuffix: post?.templateSuffix ?? '',
    visibility: post
      ? postVisibility(post, timeZone, Date.now())
      : { state: 'hidden', at: '' },
    listing,
    fields: fieldForm(post?.fields),
  };
}

const LABELS: KeptLabels<PostForm> = {
  title: 'article.field.title',
  body: 'article.field.content',
  excerpt: 'article.field.excerpt',
  handle: 'article.field.handle',
  blogId: 'cms.blog.label',
  authorUserId: 'cms.author.label',
  tags: 'cms.tags.label',
  image: 'cms.image.title',
  templateSuffix: 'cms.template.label',
  visibility: 'page.visibility.title',
};

const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

export function BlogPostEditor({
  handle,
  post,
  seo,
  translations: givenTranslations,
  blogs: givenBlogs,
  authors,
  tags,
  templates,
  clock,
  rights: given,
  revisions,
  viewerId,
  fields,
  unread = [],
}: {
  handle: string;
  /** Null for a post nobody has saved yet. */
  post: PostRecord | null;
  /** The full listing, canonical address and indexing included, when it could be read. */
  seo?: BlogPostSeoDto | null;
  translations?: ProductTranslationsDto | null;
  blogs: readonly BlogRecord[];
  authors: readonly PostAuthor[];
  tags: readonly string[];
  templates: readonly string[];
  clock: StoreClock;
  rights: ContentRights;
  revisions?: readonly SavedRevision[];
  viewerId?: string;
  /** The store's own fields for a post. */
  fields?: FieldData;
  /** What could not be read, and is said to be missing instead of drawn empty. */
  unread?: readonly Part[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const refusalText = useRefusalText();
  const [pending, startTransition] = useTransition();

  const [record, setRecord] = useState(post);
  const after = useAfterSave('blog_posts', { previewUrl: post?.previewUrl, revisions }, unread);
  const [translations, setTranslations] = useState(givenTranslations);
  const [blogs, setBlogs] = useState(givenBlogs);
  const [base, setBase] = useState<PostForm>(() =>
    formOf(post, listingForm(seo ?? post?.seo), clock.timeZone, {
      blogId: givenBlogs[0]?.id ?? '',
      authorUserId: authors.some((author) => author.authorUserId === viewerId) ? viewerId! : '',
    }),
  );
  const [form, setForm] = useState(base);
  const listing = useListing(post === null, seo, (stored) => {
    setBase((current) => ({ ...current, listing: stored }));
    setForm((current) => ({ ...current, listing: stored }));
  });
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [redirect, setRedirect] = useState(true);
  const [excerptOpen, setExcerptOpen] = useState(base.excerpt !== '');
  const [choosing, setChoosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [newBlog, setNewBlog] = useState<string | null>(null);
  const [blogProblem, setBlogProblem] = useState<string | undefined>();

  const own = useFieldData('article', fields, record?.id);
  const live = record?.status === 'published' && base.visibility.state === 'visible';
  const rights = rightsOver(given, live ? 'live' : record?.status === 'published' ? 'scheduled' : 'draft');
  const locked = pending || !rights.manage;
  const dirty = useMemo(() => differs(form, base), [form, base]);
  const leave = useLeave();
  const set = (patch: Partial<PostForm>) => setForm((current) => ({ ...current, ...patch }));
  const { withRestored, nameLater, ...kept } = useKeptForm(own, base, form, RICH, tellForm<PostForm>(t, LABELS, {
    blogId: (id: string) => blogs.find((blog) => blog.id === id)?.title ?? id,
    authorUserId: (id: string) => authors.find((author) => author.authorUserId === id)?.authorName || id,
    image: ({ alt, url }: PostImage) => [alt, url].filter(Boolean).join(' '),
    visibility: (value) => visibilityWords(value, t),
  }));
  const { offer, held } = useDeviceDraft<Record<string, unknown>>({
    kind: 'post',
    record: record?.id ?? null,
    ...kept,
    locked: !rights.manage,
    waiting: !listing.known || own.data === null,
    onRestore: (restored) => {
      setForm((current) => withRestored(current, restored));
      nameLater(restored);
      if (restored.excerpt) setExcerptOpen(true);
    },
  });

  const errorFor = (field: string): string | undefined => {
    if (!refusal?.field || refusal.conflict) return undefined;
    // The API names the date; the control that sets it is the visibility card.
    const named = refusal.field === 'publishedAt' || refusal.field === 'status' ? 'visibility' : refusal.field;
    return named === field ? refusalText(refusal) : undefined;
  };

  const blogHandle = blogs.find((blog) => blog.id === form.blogId)?.handle ?? '';

  const save = () => {
    // Said here in the reader's language, before a round trip that would say it in English.
    if (form.title.trim() === '') {
      return setRefusal({ field: 'title', reason: 'cms.title.required' });
    }
    if (wouldShowNothing(contentToShow(form, form.image), record && contentToShow(base, base.image))) {
      return setRefusal({ field: 'body', reason: 'cms.body.required' });
    }

    const changed = <K extends keyof PostForm>(key: K) => !record || differs(form[key], base[key]);
    const { title: _title, description: _description, ...extra } = changedListing(form.listing, base.listing) ?? {};
    const moved = record !== null && form.handle.trim() !== base.handle;

    const patch: Record<string, unknown> = {
      ...(changed('title') ? { title: form.title.trim() } : {}),
      ...(changed('body') ? { body: form.body } : {}),
      ...(changed('excerpt') ? { excerpt: isRichTextBlank(form.excerpt) ? null : form.excerpt } : {}),
      ...(record ? (moved ? { handle: form.handle.trim() } : {}) : form.handle.trim() ? { handle: form.handle.trim() } : {}),
      ...(form.blogId && changed('blogId') ? { blogId: form.blogId } : {}),
      ...(record
        ? changed('authorUserId') ? { authorUserId: form.authorUserId || null } : {}
        : form.authorUserId ? { authorUserId: form.authorUserId } : {}),
      ...(changed('tags') ? { tags: form.tags } : {}),
      ...(changed('image')
        ? { image: form.image ? { fileId: form.image.fileId, alt: form.image.alt } : null }
        : {}),
      ...(changed('templateSuffix') ? { templateSuffix: form.templateSuffix || null } : {}),
      ...listingWords(changedListing(form.listing, base.listing) ?? {}),
      ...postVisibilityPatch(record ? base.visibility : null, form.visibility, clock.timeZone),
      ...fieldsPatch(record ? base.fields : {}, form.fields),
      ...(REDIRECT_CHOICE_READY && moved && live ? { createRedirect: redirect } : {}),
    };

    startTransition(async () => {
      const result = await attempt(() => saveLongText(
        handle,
        'post',
        record ? { id: record.id, version: record.version } : null,
        patch,
        Object.keys(extra).length > 0 ? extra : null,
      ));
      if (result.data) setRecord(result.data);
      if (!result.ok || !result.data) return setRefusal(result);

      const saved = formOf(
        result.data,
        { ...form.listing, ...{ title: result.data.seo.title ?? '', description: result.data.seo.description ?? '' } },
        clock.timeZone,
        { blogId: '', authorUserId: '' },
      );
      setRefusal(null);
      setRemoved(result.data.removedFromBody ?? []);
      own.saved(result.data.id);
      setRedirect(true);
      setBase(saved);
      setForm(saved);
      contentWasEdited();
      // Still pending until the saved post's own screen is there, so nothing is typed into this one.
      if (!record) return startTransition(() => router.replace(storePaths.article(handle, result.data!.id)));
      const shows = saved.visibility.state === 'visible';
      if (!shows) after.dropLink();
      void after.refresh(record.id, shows && (!live || moved || patch.blogId !== undefined));
    });
  };

  const discard = () => {
    setForm(base);
    setRefusal(null);
    setRedirect(true);
    setExcerptOpen(base.excerpt !== '');
  };

  const duplicate = () =>
    leave(() =>
      startTransition(async () => {
        const result = await attempt(() => duplicatePost(record!.id));
        if (!result.ok || !result.data) return setRefusal({ ...result, again: duplicate });
        contentWasEdited();
        router.push(storePaths.article(handle, result.data.id));
      }),
    );

  const restore = (revisionId: string) =>
    leave(() =>
      startTransition(async () => {
        const result = await attempt(() => restorePost(record!.id, revisionId));
        if (!result.ok || !result.data) {
          return setRefusal({ ...result, again: () => restore(revisionId) });
        }
        const saved = formOf(result.data, base.listing, clock.timeZone, { blogId: '', authorUserId: '' });
        setRecord(result.data);
        setRefusal(null);
        setRemoved([]);
        setExcerptOpen(saved.excerpt !== '');
        setBase(saved);
        setForm(saved);
        contentWasEdited();
        void after.refresh(record!.id, false);
        void own.restored(record!.id, result.data.fieldsKept);
      }),
    );

  const createBlog = () =>
    startTransition(async () => {
      const title = (newBlog ?? '').trim();
      if (title === '') return setBlogProblem(t('cms.title.required'));
      const result = await attempt(() => saveBlog(handle, null, { title }, null));
      if (!result.ok || !result.data) return setBlogProblem(refusalText(result));
      setBlogs([...blogs, result.data]);
      set({ blogId: result.data.id });
      setNewBlog(null);
    });

  const authorLabel = (author: PostAuthor) =>
    author.authorName ||
    t(author.authorUserId === viewerId ? 'cms.author.addYourName' : 'cms.author.unnamed');
  const unnamedMe =
    form.authorUserId === viewerId &&
    authors.some((author) => author.authorUserId === viewerId && author.authorName === '');

  // A byline that is not a current member of staff stays offered until it is changed.
  const former =
    record?.authorName && !authors.some((author) => author.authorUserId === (record.authorUserId ?? ''))
      ? [{ value: record.authorUserId ?? '', label: record.authorName }]
      : [];
  const authorOptions = [
    ...(former.some((option) => option.value === '') ? [] : [{ value: '', label: t('cms.author.none') }]),
    ...former,
    ...authors.map((author) => ({ value: author.authorUserId!, label: authorLabel(author) })),
  ];

  const picker = ({ onSelect, onClose }: { onSelect(image: { url: string; alt: string }): void; onClose(): void }) => (
    <ImageChooser onSelect={onSelect} onClose={onClose} />
  );

  const { previewUrl } = after.shown;

  return (
    <Page
      title={record ? record.title : t('articles.add')}
      titleMetadata={
        <Badge tone={live ? 'success' : 'info'}>
          {t(`articles.visibility.${live ? 'visible' : 'hidden'}`)}
        </Badge>
      }
      backAction={{ content: t('articles.title'), url: storePaths.articles(handle) }}
      secondaryActions={
        record
          ? [
              ...(previewUrl
                ? [{ content: t('page.viewOnStore'), url: previewUrl, external: true }]
                : [{
                    content: t(dirty ? 'cms.preview.saved' : 'cms.preview'),
                    url: `${storePaths.article(handle, record.id)}/preview`,
                    external: true,
                  }]),
              {
                content: t('comments.manage'),
                url: `/store/${handle}/content/comments?query=${encodeURIComponent(`postId:${record.id}`)}`,
              },
              ...(given.manage
                ? [{ content: t('page.duplicate'), onAction: duplicate, disabled: pending }]
                : []),
              ...(rights.manage
                ? [
                    { content: t('cms.post.delete'), destructive: true, onAction: () => setDeleting(true), disabled: pending },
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
        onDiscard={discard}
        onReload={() => {
          // Put back first: they were just told, and pressed Reload.
          setForm(base);
          setTimeout(() => window.location.reload());
        }}
      >
        {offer}
        <DraftOffersPlace />
        <Layout>
          <Layout.Section>
            <BlockStack gap="400">
              <Card>
                <BlockStack gap="400">
                  <TextField
                    label={t('article.field.title')}
                    value={form.title}
                    maxLength={TITLE_MAX}
                    autoComplete="off"
                    disabled={locked}
                    onChange={(title) => set({ title })}
                    error={errorFor('title')}
                  />
                  <RichTextEditor
                    label={t('article.field.content')}
                    value={form.body}
                    disabled={locked}
                    onChange={(body) => set({ body })}
                    error={errorFor('body')}
                    renderImagePicker={picker}
                    renderVideoPicker={chooseVideo}
                  />
                </BlockStack>
              </Card>

              <Card>
                {excerptOpen ? (
                  <RichTextEditor
                    label={t('article.field.excerpt')}
                    value={form.excerpt}
                    disabled={locked}
                    onChange={(excerpt) => set({ excerpt })}
                    helpText={t('cms.excerpt.help')}
                    error={errorFor('excerpt')}
                    renderImagePicker={picker}
                    renderVideoPicker={chooseVideo}
                  />
                ) : (
                  <InlineStack align="space-between" blockAlign="center">
                    <Text as="h2" variant="headingSm">
                      {t('article.field.excerpt')}
                    </Text>
                    {rights.manage ? (
                      <Button size="slim" onClick={() => setExcerptOpen(true)}>
                        {t('cms.excerpt.add')}
                      </Button>
                    ) : null}
                  </InlineStack>
                )}
              </Card>

              {listing.known ? (
                <SearchListingCard
                  value={form.listing}
                  onChange={(listing) => set({ listing })}
                  address={form.handle}
                  onAddress={(next) => set({ handle: next })}
                  savedAddress={record ? base.handle : ''}
                  wasLive={live}
                  path={storefrontPaths.blogPost(blogHandle || '…', '')}
                  fallbackTitle={form.title}
                  fallbackDescription={plainText(form.excerpt) || plainText(form.body)}
                  descriptionAdvice={DESCRIPTION_ADVICE}
                  redirects={[{ labelKey: 'cms.redirect.one', checked: redirect, onChange: setRedirect }]}
                  disabled={locked}
                  readOnly={!rights.manage}
                  errorFor={errorFor}
                />
              ) : (
                <UnreadPart title={t('page.seo.title')} kept={held} read={() => readListing('blog_posts', record!.id)} onRead={listing.take} />
              )}

              <FieldsCard
                handle={handle}
                fields={own}
                held={held}
                value={form.fields}
                disabled={locked}
                onChange={(fields) => set({ fields })}
                errorFor={errorFor}
              />

              {translations ? (
                <TranslationsEditorPanel
                  translations={translations}
                  kindOf={(field) => (field === 'body' || field === 'excerpt' ? 'rich' : 'line')}
                  keep={record ? `post:${record.id}` : undefined}
                  revision={record?.version}
                  emptyKey="article.translations.none"
                  readOnly={!rights.manage}
                  labelFor={(field) => t(`article.field.${field}`)}
                  read={(locale) => attempt(() => readArticleTranslations(record!.id, locale))}
                  save={(locale, values, revisions) => attempt(() => saveLongText(handle, 'translations', 'blog_posts', record!.id, locale, values, revisions))}
                />
              ) : unread.includes('translations') && record ? (
                <UnreadPart
                  title={t('product.translations.title')}
                  keep={`post:${record.id}`}
                  read={() => readTranslations('blog_posts', record.id)}
                  onRead={setTranslations}
                />
              ) : null}
            </BlockStack>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <BlockStack gap="400">
              <VisibilityCard
                allowPast
                words="articles.visibility"
                value={form.visibility}
                onChange={(visibility) => set({ visibility })}
                clock={clock}
                disabled={locked || !rights.publish}
                error={errorFor('visibility')}
              />

              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">
                    {t('cms.image.title')}
                  </Text>
                  {form.image ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={form.image.url}
                        alt={form.image.alt}
                        data-featured-image
                        style={{ width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 8 }}
                      />
                      <TextField
                        label={t('cms.image.alt')}
                        value={form.image.alt}
                        autoComplete="off"
                        disabled={locked}
                        onChange={(alt) => set({ image: { ...form.image!, alt } })}
                        helpText={t('cms.image.alt.help')}
                      />
                      <InlineStack gap="200">
                        <Button size="slim" disabled={locked} onClick={() => setChoosing(true)}>
                          {t('cms.image.change')}
                        </Button>
                        <Button size="slim" disabled={locked} onClick={() => set({ image: null })}>
                          {t('cms.image.remove')}
                        </Button>
                      </InlineStack>
                    </>
                  ) : (
                    <div>
                      <Button disabled={locked} onClick={() => setChoosing(true)}>
                        {t('cms.image.add')}
                      </Button>
                    </div>
                  )}
                  {errorFor('image') ? (
                    <Text as="p" tone="critical" variant="bodySm">
                      {errorFor('image')}
                    </Text>
                  ) : null}
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">
                    {t('cms.organization')}
                  </Text>
                  <Select
                    label={t('cms.author.label')}
                    value={form.authorUserId}
                    options={authorOptions}
                    disabled={locked}
                    onChange={(authorUserId) => set({ authorUserId })}
                    error={errorFor('authorUserId')}
                  />
                  {unnamedMe ? <Link url="/account">{t('cms.author.addYourName.why')}</Link> : null}
                  <Select
                    label={t('cms.blog.label')}
                    value={form.blogId}
                    options={[
                      ...(form.blogId === '' ? [{ value: '', label: t('cms.blog.first') }] : []),
                      // The list of blogs could not be read. Showing another blog's name would be a lie.
                      ...(form.blogId !== '' && !blogs.some((blog) => blog.id === form.blogId)
                        ? [{ value: form.blogId, label: t('cms.blog.current') }]
                        : []),
                      ...blogs.map((blog) => ({ value: blog.id, label: blog.title })),
                      { value: NEW_BLOG, label: t('cms.blog.create') },
                    ]}
                    disabled={locked}
                    onChange={(blogId) => {
                      if (blogId !== NEW_BLOG) return set({ blogId });
                      setBlogProblem(undefined);
                      setNewBlog('');
                    }}
                    error={errorFor('blogId')}
                  />
                  <TagsField
                    value={form.tags}
                    onChange={(next) => set({ tags: next })}
                    used={[...new Set([...tags, ...base.tags])]}
                    disabled={locked}
                    error={errorFor('tags')}
                  />
                </BlockStack>
              </Card>

              <TemplateCard
                value={form.templateSuffix}
                onChange={(templateSuffix) => set({ templateSuffix })}
                options={templates}
                disabled={locked}
                error={errorFor('templateSuffix')}
              />
              {record ? (
                <VersionsCard
                  missing={after.missing.includes('revisions')}
                  read={() => readAfterSave('blog_posts', record.id, false)}
                  onRead={after.take}
                  current={record}
                  versions={after.shown.revisions ?? []}
                  note={t('article.versions.note')}
                  clock={clock}
                  pending={pending}
                  onRestore={rights.manage ? restore : undefined}
                  fieldLines={(version) => own.lines(version.fields)}
                />
              ) : null}
            </BlockStack>
          </Layout.Section>
        </Layout>
        <Box paddingBlockStart="400" />
      </SaveFrame>

      {choosing ? (
        <ImageChooser
          onClose={() => setChoosing(false)}
          onSelect={(image) => {
            set({ image });
            setChoosing(false);
          }}
        />
      ) : null}

      <Modal
        open={newBlog !== null}
        title={t('cms.blog.create')}
        onClose={() => setNewBlog(null)}
        primaryAction={{ content: t('cms.blog.createAction'), loading: pending, onAction: createBlog }}
        secondaryAction={{ content: t('cms.cancel'), onAction: () => setNewBlog(null) }}
      >
        <TextField
          label={t('blogs.field.title')}
          value={newBlog ?? ''}
          maxLength={TITLE_MAX}
          autoComplete="off"
          onChange={(next) => {
            setNewBlog(next);
            setBlogProblem(undefined);
          }}
          error={blogProblem}
        />
      </Modal>

      <ConfirmDelete
        open={deleting}
        title={t('cms.post.delete.title', { title: record?.title ?? '' })}
        body={t('cms.post.delete.body')}
        linked={{ target: 'article', id: record?.id }}
        run={() => deletePost(record!.id)}
        onClose={() => setDeleting(false)}
        onDone={() => {
          router.push(storePaths.articles(handle));
        }}
      />
    </Page>
  );
}
