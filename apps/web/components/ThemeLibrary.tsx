'use client';

/**
 * Web · components/ThemeLibrary.tsx
 * The themes a store has, and the one its visitors see.
 *
 * The live theme stands apart from the drafts rather than being a row with a
 * badge. Publishing replaces what every visitor sees and deleting cannot be
 * undone, so both ask first and both name the theme they are about.
 * Layer: web.
 */

import { useRef, useState, type ReactNode } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Modal,
  Page,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import {
  deleteTheme,
  downloadTheme,
  duplicateTheme,
  publishThemeLive,
  renameTheme,
  themePreviewLink,
  type ThemeResult,
} from '../app/actions/theme-library';
import { installTheme } from '../app/actions/themes';
import { themeMessage } from '../lib/theme-messages';
import { ActionMenu } from './theme-editor/ActionMenu';
import { Glyph } from './theme-editor/glyphs';
import { useFormWork } from './platform/use-form-work';

export interface ThemeDto {
  readonly id: string;
  readonly name: string;
  readonly role: 'main' | 'unpublished' | 'development';
  readonly versionRef: string;
  readonly updatedAt?: string | null;
}

export interface ThemeLibraryProps {
  readonly handle: string;
  /** The reader's language, so a date is written the way they write one. */
  readonly locale: string;
  readonly themes: readonly ThemeDto[];
  /** Said first while visitors cannot see any of these themes. */
  readonly privacy?: ReactNode;
}

/** The server refuses the same size; checking here saves a long upload. */
const UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024;
const NAME_LIMIT = 50;

type Dialog = { readonly kind: 'publish' | 'delete' | 'rename'; readonly theme: ThemeDto };

interface Notice {
  readonly tone: 'success' | 'critical';
  readonly title?: string;
  readonly text: string;
  readonly details?: readonly string[];
}

export function ThemeLibrary({ handle, locale, themes, privacy }: ThemeLibraryProps) {
  const t = useTranslate();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  /** A refused name is said beside the name, which stays where it was typed. */
  const refuse = (said: Notice) => {
    if (dialog?.kind === 'rename') return setNameError(said.text);
    setDialog(null);
    setNotice(said);
  };
  const [pending, startTransition] = useFormWork((text) => refuse({ tone: 'critical', text }));
  const fileInput = useRef<HTMLInputElement>(null);

  const live = themes.find((theme) => theme.role === 'main');
  const drafts = themes.filter((theme) => theme.role !== 'main');

  const refused = (result: ThemeResult, title?: string): Notice => ({
    tone: 'critical',
    title,
    text: themeMessage(t, result),
    details: (result.problems ?? []).map((problem) =>
      problem.pointer ? `${problem.pointer}: ${problem.detail}` : problem.detail,
    ),
  });

  const act = (work: () => Promise<ThemeResult>, done?: string) => {
    setNotice(null);
    startTransition(async () => {
      const result = await work();
      if (!result.ok) return refuse(refused(result));
      setDialog(null);
      if (done) setNotice({ tone: 'success', text: done });
    });
  };

  const upload = (file: File) => {
    if (fileInput.current) fileInput.current.value = '';
    if (file.size >= UPLOAD_LIMIT_BYTES) {
      setNotice(refused({ ok: false, code: 'archive_too_large' }, t('themes.upload.refused')));
      return;
    }
    setNotice(null);
    setUploading(true);
    startTransition(async () => {
      try {
        const archive = await readAsBase64(file);
        if (archive === null) {
          setNotice({ tone: 'critical', text: t('themes.upload.unreadable') });
          return;
        }
        const result = await installTheme(handle, archive);
        if (!result.ok) {
          setNotice(refused(result, t('themes.upload.refused')));
          return;
        }
        setNotice({
          tone: 'success',
          text: t('themes.upload.done', { name: result.name ?? '', count: result.fileCount ?? 0 }),
          details: result.warningCount
            ? [t('themes.upload.warnings', { count: result.warningCount })]
            : [],
        });
      } catch {
        setNotice({ tone: 'critical', text: t('themes.error.unreachable') });
      } finally {
        setUploading(false);
      }
    });
  };

  const preview = (theme: ThemeDto) => {
    // Opened before the request: a window opened after one is blocked as a pop-up.
    const tab = window.open('', '_blank');
    startTransition(async () => {
      const result = await themePreviewLink(theme.id);
      if (result.ok && result.data && tab) {
        tab.opener = null;
        tab.location.href = result.data.url;
        return;
      }
      tab?.close();
      if (!result.ok) setNotice(refused(result));
    });
  };

  const download = (theme: ThemeDto) => {
    setNotice(null);
    startTransition(async () => {
      const result = await downloadTheme(theme.id);
      if (!result.ok || !result.data) {
        setNotice(refused(result));
        return;
      }
      const bytes = Uint8Array.from(atob(result.data.archiveBase64), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = result.data.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });
  };

  const rename = (theme: ThemeDto) => {
    if (name.trim() === '') {
      setNameError(t('themes.error.nameRequired'));
      return;
    }
    if (name.trim().length > NAME_LIMIT) {
      setNameError(t('themes.error.nameTooLong'));
      return;
    }
    act(() => renameTheme(handle, theme.id, name.trim()), t('themes.library.renamed'));
  };

  const card = (theme: ThemeDto) => {
    const isLive = theme.role === 'main';
    const copy = t('themes.library.copyOf', { name: theme.name }).slice(0, NAME_LIMIT).trim();
    return (
      <Card key={theme.id}>
        <InlineStack align="space-between" blockAlign="center" gap="300">
          <BlockStack gap="100">
            <InlineStack gap="200" blockAlign="center">
              <Text as="h3" variant="headingMd" breakWord>
                {theme.name}
              </Text>
              <Badge tone={isLive ? 'success' : undefined}>
                {t(isLive ? 'themes.live' : 'themes.library.draft')}
              </Badge>
            </InlineStack>
            {theme.updatedAt ? (
              <Text as="p" tone="subdued" variant="bodySm">
                {t('themes.library.savedAt', { date: formatDate(theme.updatedAt, locale) })}
              </Text>
            ) : null}
          </BlockStack>

          <InlineStack gap="200" blockAlign="center">
            <ActionMenu
              label={t('themes.library.moreFor', { name: theme.name })}
              disabled={pending}
              items={[
                { content: t('themes.library.preview'), onAction: () => preview(theme) },
                {
                  content: t('themes.library.rename'),
                  onAction: () => {
                    setName(theme.name);
                    setNameError(undefined);
                    setDialog({ kind: 'rename', theme });
                  },
                },
                {
                  content: t('themes.library.duplicate'),
                  onAction: () =>
                    act(
                      () => duplicateTheme(handle, theme.id, copy),
                      t('themes.library.duplicated', { name: copy }),
                    ),
                },
                { content: t('themes.library.download'), onAction: () => download(theme) },
                // A live theme has no Delete at all: the server refuses it too.
                ...(isLive
                  ? []
                  : [
                      {
                        content: t('themes.library.delete'),
                        destructive: true,
                        onAction: () => setDialog({ kind: 'delete', theme }),
                      },
                    ]),
              ]}
            >
              <Glyph name="more" />
            </ActionMenu>
            {isLive ? null : (
              <Button disabled={pending} onClick={() => setDialog({ kind: 'publish', theme })}>
                {t('themes.publish')}
              </Button>
            )}
            <Button
              variant={isLive ? 'primary' : undefined}
              url={`/store/${handle}/themes/editor?theme=${encodeURIComponent(theme.id)}`}
            >
              {t('themes.library.edit')}
            </Button>
          </InlineStack>
        </InlineStack>
      </Card>
    );
  };

  const about = dialog?.theme.name ?? '';

  return (
    <Page title={t('themes.title')} subtitle={t('themes.library.subtitle')}>
      <BlockStack gap="500">
        {privacy}
        {notice ? (
          <Banner tone={notice.tone} title={notice.title} onDismiss={() => setNotice(null)}>
            <BlockStack gap="150">
              <Text as="p">{notice.text}</Text>
              {/* Every problem, so one upload produces one round of fixes. */}
              {notice.details?.length ? (
                <ul style={{ margin: 0, paddingInlineStart: 20 }}>
                  {notice.details.map((detail) => (
                    <li key={detail}>
                      <Text as="span" variant="bodySm" breakWord>
                        {detail}
                      </Text>
                    </li>
                  ))}
                </ul>
              ) : null}
            </BlockStack>
          </Banner>
        ) : null}

        {live ? card(live) : null}

        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">
            {t('themes.library.drafts')}
          </Text>
          {drafts.length === 0 ? (
            <Text as="p" tone="subdued">
              {t(live ? 'themes.library.noDrafts' : 'themes.library.noThemes')}
            </Text>
          ) : (
            drafts.map(card)
          )}
        </BlockStack>

        <Card>
          <InlineStack align="space-between" blockAlign="center" gap="300">
            <Box maxWidth="560px">
              <BlockStack gap="100">
                <Text as="h2" variant="headingMd">
                  {t('themes.upload.title')}
                </Text>
                <Text as="p" tone="subdued" variant="bodySm">
                  {t(uploading ? 'themes.upload.checking' : 'themes.upload.body')}
                </Text>
              </BlockStack>
            </Box>
            <input
              ref={fileInput}
              type="file"
              accept=".zip,application/zip"
              hidden
              aria-label={t('themes.upload.choose')}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) upload(file);
              }}
            />
            <Button
              loading={uploading}
              disabled={pending}
              onClick={() => fileInput.current?.click()}
            >
              {t('themes.upload.choose')}
            </Button>
          </InlineStack>
        </Card>
      </BlockStack>

      <Modal
        open={dialog?.kind === 'publish'}
        title={t('themes.library.publishTitle', { name: about })}
        onClose={() => setDialog(null)}
        secondaryAction={{ content: t('products.archive.cancel'), onAction: () => setDialog(null) }}
        primaryAction={{
          content: t('themes.publish'),
          loading: pending,
          onAction: () =>
            dialog &&
            act(
              () => publishThemeLive(handle, dialog.theme.id),
              t('themes.library.published', { name: about }),
            ),
        }}
      >
        {live
          ? t('themes.library.publishBody', { name: about, live: live.name })
          : t('themes.library.publishFirst', { name: about })}
      </Modal>

      <Modal
        open={dialog?.kind === 'delete'}
        destructive
        title={t('themes.library.deleteTitle', { name: about })}
        onClose={() => setDialog(null)}
        secondaryAction={{ content: t('products.archive.cancel'), onAction: () => setDialog(null) }}
        primaryAction={{
          content: t('themes.library.delete'),
          loading: pending,
          onAction: () =>
            dialog &&
            act(
              () => deleteTheme(handle, dialog.theme.id),
              t('themes.library.deleted', { name: about }),
            ),
        }}
      >
        {t('themes.library.deleteBody')}
      </Modal>

      <Modal
        open={dialog?.kind === 'rename'}
        title={t('themes.library.renameTitle')}
        onClose={() => setDialog(null)}
        secondaryAction={{ content: t('products.archive.cancel'), onAction: () => setDialog(null) }}
        primaryAction={{
          content: t('themes.library.rename'),
          loading: pending,
          onAction: () => dialog && rename(dialog.theme),
        }}
      >
        <TextField
          label={t('themes.library.name')}
          value={name}
          onChange={(next) => {
            setName(next);
            setNameError(undefined);
          }}
          error={nameError}
          autoComplete="off"
        />
      </Modal>
    </Page>
  );
}

/** A file's bytes as base64, or null when the browser cannot read it. */
function readAsBase64(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    // A data URL carries its type before the comma; only what follows is the file.
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

/** In UTC, because the server renders it first and both must write the same. */
function formatDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date);
}
