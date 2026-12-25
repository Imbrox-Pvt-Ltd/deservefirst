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

import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';

import { storePaths } from '@deservefirst/contracts';
import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Menu,
  Modal,
  Page,
  Text,
  TextField,
  toast,
  useTranslate,
} from '@deservefirst/ui';

import {
  deleteTheme,
  downloadTheme,
  duplicateTheme,
  publishThemeLive,
  renameTheme,
  type ThemeResult,
} from '../app/actions/theme-library';
import { AUDIENCE, hasErrors, problemText, themeMessage, type Audience, type ThemeRefusal } from '../lib/theme-messages';
import { openThemePreview } from '../lib/open-theme-preview';
import { uploadThemeArchive } from '../lib/upload-file';
import { BrokenFiles } from './theme-editor/BrokenFiles';
import { ThemePicture } from './ThemePicture';
import { ThemeRenderProblems, type ThemeRenderProblem } from './ThemeRenderProblems';
import { useStoreTime } from './StoreTime';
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
  readonly themes: readonly ThemeDto[];
  readonly problems?: readonly ThemeRenderProblem[];
  /** The address visitors use. */
  readonly storeUrl?: string | null;
  readonly audience?: Audience | null;
  /** Said first while visitors cannot see any of these themes. */
  readonly privacy?: ReactNode;
}

/** The server refuses the same size; checking here saves a long upload. */
const UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024;
const NAME_LIMIT = 50;

type Dialog = {
  readonly kind: 'publish' | 'delete' | 'rename';
  readonly theme: ThemeDto;
  /** What is broken in the theme, once the server has said so. */
  readonly broken?: readonly string[];
};

interface Notice {
  readonly tone: 'success' | 'critical';
  readonly title?: string;
  readonly text: string;
  readonly details?: readonly string[];
}

export function ThemeLibrary({ handle, themes, problems = [], storeUrl, audience = null, privacy }: ThemeLibraryProps) {
  const t = useTranslate();
  const router = useRouter();
  const when = useStoreTime();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [importing, setImporting] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  /** 0 to 1 while it is on its way; at 1 the server is checking it. */
  const [sent, setSent] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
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

  const refused = (result: ThemeResult & ThemeRefusal, title?: string): Notice => ({
    tone: 'critical',
    title,
    text: themeMessage(t, result),
    details: (result.problems ?? []).map((problem) => problemText(t, problem)),
  });

  const act = (work: () => Promise<ThemeResult>, done?: string) => {
    setNotice(null);
    startTransition(async () => {
      const result = await work();
      if (!result.ok) return refuse(refused(result));
      setDialog(null);
      if (done) toast(done);
    });
  };

  const publish = ({ theme, broken }: Dialog) => {
    setNotice(null);
    startTransition(async () => {
      const result = await publishThemeLive(handle, theme.id, broken !== undefined);
      // Asked again, now with what visitors would not see.
      if (hasErrors(result)) return setDialog({ kind: 'publish', theme, broken: refused(result).details });
      if (!result.ok) return refuse(refused(result));
      setDialog(null);
      toast(t('themes.library.published', { name: theme.name }));
    });
  };

  const upload = (file: File) => {
    if (fileInput.current) fileInput.current.value = '';
    setImporting(false);
    if (file.size >= UPLOAD_LIMIT_BYTES) {
      setNotice(refused({ ok: false, code: 'archive_too_large' }, t('themes.upload.refused')));
      return;
    }
    setNotice(null);
    setSent(0);
    startTransition(async () => {
      const result = await uploadThemeArchive({ handle, file, onProgress: setSent, onHeld: setHeld });
      setSent(null);
      if (!result.ok || !result.data) {
        setNotice(refused(result, t('themes.upload.refused')));
        return;
      }
      const { name: added, fileCount, warnings } = result.data;
      const named = warnings.filter(({ key }) => key !== undefined);
      const others = warnings.length - named.length;
      setNotice({
        tone: 'success',
        text: t('themes.upload.done', { name: added, count: fileCount }),
        details: [
          ...named.map(({ file: path, line, message, key, params }) =>
            problemText(t, { detail: message, pointer: `${path}:${line}`, reason: key, params }),
          ),
          // "The theme works" is not said below something that does not.
          ...(others > 0 ? [t(named.length > 0 ? 'themes.upload.otherNotes' : 'themes.upload.warnings', { count: others })] : []),
        ],
      });
      router.refresh();
    });
  };

  const preview = (theme: ThemeDto) =>
    startTransition(async () => {
      const refusedLink = await openThemePreview(theme.id);
      if (refusedLink) setNotice(refused(refusedLink));
    });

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

  const more = (theme: ThemeDto) => {
    // Numbered, so that the question "publish which?" never names two themes the same.
    const first = t('themes.library.copyOf', { name: theme.name }).slice(0, NAME_LIMIT - 5).trim();
    let copy = first;
    for (let number = 2; themes.some((one) => one.name === copy); number += 1) copy = `${first} (${number})`;
    return (
      <Menu
        label={t('themes.library.moreFor', { name: theme.name })}
        icon="more"
        iconOnly
        variant="tertiary"
        align="end"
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
              act(() => duplicateTheme(handle, theme.id, copy), t('themes.library.duplicated', { name: copy })),
          },
          { content: t('themes.library.download'), onAction: () => download(theme) },
          // A live theme has no Delete at all: the server refuses it too.
          ...(theme.role === 'main'
            ? []
            : [
                {
                  content: t('themes.library.delete'),
                  destructive: true,
                  onAction: () => setDialog({ kind: 'delete', theme }),
                },
              ]),
        ]}
      />
    );
  };
  const saved = ({ updatedAt }: ThemeDto) =>
    updatedAt ? t('themes.library.savedAt', { date: when(updatedAt, { withTime: true }) }) : null;
  const edit = (theme: ThemeDto) => (
    <Button url={storePaths.themeEditor(handle, theme.id)}>
      {t('themes.library.edit')}
    </Button>
  );

  /** What visitors see, as large as the page allows, with its name on it. */
  const shown = (theme: ThemeDto) => (
    <section className="df-theme">
      <ThemePicture themeId={theme.id} />
      <div className="df-theme__about">
        <div className="df-theme__words">
          <h2 className="df-theme__name">{storeUrl ? new URL(storeUrl).host : theme.name}</h2>
          <p className="df-theme__line">
            {[storeUrl ? theme.name : null, t('themes.live'), saved(theme)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="df-theme__actions">
          {edit(theme)}
          {more(theme)}
        </div>
      </div>
    </section>
  );

  const draft = (theme: ThemeDto) => (
    <Card key={theme.id}>
      <InlineStack align="space-between" blockAlign="center" gap="300">
        <BlockStack gap="100">
          <InlineStack gap="200" blockAlign="center">
            <Text as="h3" variant="headingMd" breakWord>
              {theme.name}
            </Text>
            <Badge>{t('themes.library.draft')}</Badge>
          </InlineStack>
          {theme.updatedAt ? (
            <Text as="p" tone="subdued" variant="bodySm">
              {saved(theme)}
            </Text>
          ) : null}
        </BlockStack>
        <InlineStack gap="200" blockAlign="center">
          <Button disabled={pending} onClick={() => setDialog({ kind: 'publish', theme })}>
            {t('themes.publish')}
          </Button>
          {edit(theme)}
          {more(theme)}
        </InlineStack>
      </InlineStack>
    </Card>
  );

  const about = dialog?.theme.name ?? '';

  return (
    <Page
      title={t('themes.title')}
      secondaryActions={storeUrl && live ? [{ content: t('themes.library.viewStore'), url: storeUrl, external: true }] : []}
    >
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

        <ThemeRenderProblems problems={problems} themes={themes} />

        {live ? shown(live) : null}

        <BlockStack gap="300">
          <InlineStack align="space-between" blockAlign="center" gap="300">
            <Text as="h2" variant="headingMd">
              {t('themes.library.drafts')}
            </Text>
            <Menu
              label={t('themes.import')}
              align="end"
              disabled={pending}
              items={[{ content: t('themes.upload.choose'), icon: 'upload', onAction: () => setImporting(true) }]}
            />
          </InlineStack>
          {/* Always here, so that the first words are read out as well. */}
          <div role="status">
            {sent === null ? null : (
              <Card>
                <Text as="p">
                  {held
                    ? t('files.upload.state.held')
                    : sent < 1
                      ? t('themes.upload.sending', { percent: Math.floor(sent * 100) })
                      : t('themes.upload.checking')}
                </Text>
              </Card>
            )}
          </div>
          {drafts.length === 0 ? (
            <Text as="p" tone="subdued">
              {t(live ? 'themes.library.noDrafts' : 'themes.library.noThemes')}
            </Text>
          ) : (
            drafts.map(draft)
          )}
        </BlockStack>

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
      </BlockStack>

      <Modal
        open={importing}
        title={t('themes.import')}
        onClose={() => setImporting(false)}
        secondaryAction={{ content: t('products.archive.cancel'), onAction: () => setImporting(false) }}
        primaryAction={{ content: t('themes.import.file'), onAction: () => fileInput.current?.click() }}
      >
        {t('themes.upload.body')}
      </Modal>

      <Modal
        open={dialog?.kind === 'publish'}
        title={t('themes.library.publishTitle', { name: about })}
        onClose={() => setDialog(null)}
        secondaryAction={{ content: t('products.archive.cancel'), onAction: () => setDialog(null) }}
        primaryAction={{
          content: t(dialog?.broken ? 'themes.publishAnyway' : 'themes.publish'),
          loading: pending,
          onAction: () => dialog && publish(dialog),
        }}
      >
        <BlockStack gap="300">
          {dialog?.broken ? <BrokenFiles details={dialog.broken} /> : null}
          <Text as="p">
            {live
              ? t('themes.library.publishBody', { name: about, live: live.name })
              : t('themes.library.publishFirst', { name: about })}
          </Text>
          {audience ? <Text as="p">{t(AUDIENCE[audience])}</Text> : null}
        </BlockStack>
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
