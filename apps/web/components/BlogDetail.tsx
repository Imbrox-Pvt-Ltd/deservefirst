'use client';

/**
 * Web · components/BlogDetail.tsx
 * One blog: its title, its address, and its other languages.
 *
 * **B55-005.** A blog could be created implicitly — the platform makes "News"
 * when the first post is saved — and never renamed or translated afterwards,
 * because nothing in the admin could reach it. Its title is the heading on
 * `/blogs/news` and the name every article page shows above the post, so a
 * French shop had one English word left on every article it published.
 *
 * The handle is shown and NOT editable. A blog's handle is its URL, moving it
 * means a redirect and every menu entry that names it, and it is the same
 * translated-address question §37.6 owns — so the screen says where the blog
 * lives rather than offering a field that would need half a decision.
 * Layer: web.
 */

import {
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Page,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { readBlogTranslations, renameBlog, saveBlogTranslations } from '../app/actions/content-editing';
import { TranslationsEditorPanel } from './TranslationsEditorPanel';
import type { BlogDto, ProductTranslationsDto } from '../lib/types';

export function BlogDetail({
  handle,
  blog,
  translations,
}: {
  handle: string;
  blog: BlogDto;
  translations?: ProductTranslationsDto | null;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(blog);
  const [title, setTitle] = useState(blog.title);
  const [banner, setBanner] = useState<{ tone: 'critical' | 'success'; message: string } | null>(
    null,
  );

  const dirty = title !== saved.title;

  const commit = () =>
    startTransition(async () => {
      const result = await renameBlog(handle, blog.id, saved.version, title);
      if (!result.ok || !result.data) {
        /**
         * The refusal in the merchant's own language (§4.9.4 / §9.24) — the
         * English sentence is the fallback for anything not yet migrated.
         */
        setBanner({
          tone: 'critical',
          message: result.reason
            ? t(result.reason, result.params)
            : (result.error ?? t('blogs.failed')),
        });
        return;
      }

      setSaved(result.data);
      setTitle(result.data.title);
      setBanner({ tone: 'success', message: t('blogs.saved') });
      // The posts list shows the blog's name; a rename that left it stale would
      // read as a save that did not happen.
      router.refresh();
    });

  return (
    <Page
      title={saved.title}
      backAction={{ url: `/store/${handle}/content/blogs` }}
    >
      <BlockStack gap="400">
        {banner ? (
          <Banner tone={banner.tone}>
            <Text as="p">{banner.message}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <TextField
              label={t('blogs.field.title')}
              value={title}
              autoComplete="off"
              disabled={pending}
              onChange={setTitle}
            />
            <TextField
              label={t('blogs.field.handle')}
              value={saved.handle}
              autoComplete="off"
              disabled
              // Shown, never edited — see the note at the top of this file.
              onChange={() => {}}
              helpText={t('blogs.field.handle.help', { handle: saved.handle })}
            />
            <InlineStack>
              <Button variant="primary" loading={pending} disabled={!dirty} onClick={commit}>
                {t('blogs.save')}
              </Button>
            </InlineStack>
          </BlockStack>
        </Card>

        {/**
          * This blog in the store's other languages.
          *
          * The same panel the product, collection, page and article screens
          * use — one implementation, so "a blank clears" cannot come to mean
          * two things. Only the title: the handle is the address.
          */}
        {translations ? (
          <TranslationsEditorPanel
            translations={translations}
            emptyKey="blog.translations.none"
            labelFor={(field) => t(`blogs.field.${field}`)}
            read={(locale) => readBlogTranslations(blog.id, locale)}
            save={(locale, values) => saveBlogTranslations(handle, blog.id, locale, values)}
          />
        ) : null}
      </BlockStack>
    </Page>
  );
}
