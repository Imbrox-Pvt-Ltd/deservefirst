'use client';

/**
 * Web · components/theme-editor/ThemeEditor.tsx
 * The theme editor: what is on the page, the page itself, and its settings.
 *
 * Changes are kept as a draft on the server and shown in the preview. Visitors
 * see them after Save when the theme is live, or after Publish when it is not.
 *
 * Which theme, template and sample record are open live in the address (§24),
 * so a link opens the same thing for a colleague and a reload comes back to it.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';

import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Divider,
  InlineStack,
  Modal,
  Select,
  Text,
  color,
  useTranslate,
} from '@deservefirst/ui';

import { discardThemeDraft } from '../../app/actions/theme-editor';
import { publishThemeLive } from '../../app/actions/theme-library';
import { hasErrors, problemText, templateLabel, themeMessage } from '../../lib/theme-messages';
import { BrokenFiles } from './BrokenFiles';
import { CreateTemplateDialog, alternateTypes } from './CreateTemplateDialog';
import { PreviewRefresh } from './FileSetting';
import { Glyph, type GlyphName } from './glyphs';
import { PreviewPane, type PreviewTarget } from './PreviewPane';
import { ResourcePicker } from './ResourcePicker';
import { SectionTree } from './SectionTree';
import { SettingsPanel } from './SettingsPanel';
import type { PickFrom } from '../../app/actions/theme-resources';
import { useLeave, useUnsavedChanges } from '../platform/UnsavedGuard';
import type { OpenDocument, Selection, ThemeAbout } from './types';
import { useThemeDocuments } from './use-theme-documents';

export interface ThemeEditorProps {
  readonly storeHandle: string;
  readonly themeId: string;
  readonly themeName: string;
  readonly live: boolean;
  /** False for a template written in code, which has no sections. */
  readonly editable: boolean;
  readonly templatePath: string;
  readonly templates: readonly string[];
  /** Top to bottom: header groups, the template, other groups. Then the theme settings. */
  readonly documents: readonly OpenDocument[];
  readonly preview: PreviewTarget;
  /** The kind of record this template shows, when it shows one. */
  readonly sampleType: string | null;
  readonly sample: string | null;
  /** Which of them: the entries of one content type. */
  readonly sampleFrom?: PickFrom;
  /** What the pages of this template are about. */
  readonly about: ThemeAbout;
  /** Sections whose schema could not be read, so the merchant is told which. */
  readonly unusable: readonly { readonly type: string }[];
  readonly unsaved: readonly string[];
}

/**
 * As tall as what is left under the bars above it, which `useTopOffset` measures:
 * a notice over the page pushed the settings below the window. Three columns when
 * there is room for them. Below that the settings slide up
 * over the preview; on a phone the preview sits under the list.
 */
const LAYOUT = `
.theme-editor { display: grid; grid-template-columns: 300px minmax(0, 1fr) 340px; height: calc(100vh - var(--theme-editor-top, 124px)); min-height: 320px; }
.theme-editor > * { box-sizing: border-box; min-width: 0; overflow-y: auto; }
.theme-editor__list { border-inline-end: 1px solid ${color('border')}; padding: 12px; }
.theme-editor__preview { background: ${color('surfaceSecondary')}; padding: 8px; }
.theme-editor__settings { border-inline-start: 1px solid ${color('border')}; padding: 16px; background: ${color('surface')}; }
.theme-editor__close { display: none; }
@media (max-width: 1599px) {
  .theme-editor { position: relative; grid-template-columns: 300px minmax(0, 1fr); }
  .theme-editor__settings { position: absolute; inset-inline: 300px 0; bottom: 0; max-height: 50%; border: 0; border-block-start: 1px solid ${color('borderStrong')}; box-shadow: 0 -8px 24px rgba(0,0,0,.12); }
  .theme-editor__settings[data-open='false'] { display: none; }
  .theme-editor__close { display: flex; justify-content: flex-end; }
}
@media (max-width: 799px) {
  .theme-editor { display: block; height: auto; }
  .theme-editor__list { border: 0; }
  .theme-editor__preview { height: 70vh; }
  .theme-editor__settings { position: fixed; inset-inline: 0; max-height: 55vh; z-index: 20; }
}`;

/** Keeps `--theme-editor-top` at the space above the columns, whatever is there. */
function useTopOffset() {
  const columns = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = columns.current;
    if (!element) return;
    const measure = () => {
      // Where it sits before any scrolling, whichever parent does the scrolling.
      let top = element.getBoundingClientRect().top;
      for (let at = element.parentElement; at; at = at.parentElement) top += at.scrollTop;
      element.style.setProperty('--theme-editor-top', `${Math.round(top)}px`);
    };
    measure();
    // Anything above that opens, closes or wraps changes the size of a parent.
    const observer = new ResizeObserver(measure);
    for (let at = element.parentElement; at; at = at.parentElement) observer.observe(at);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return columns;
}

const NEW_RECORD: Readonly<Record<string, string>> = {
  article: 'content/articles/new',
  blog: 'content/blogs/new',
  page: 'pages/new',
  entry: 'content/metaobjects',
};

function newRecordUrl(storeHandle: string, kind: string | null): string | null {
  const path = kind === null ? undefined : NEW_RECORD[kind];
  return path ? `/store/${storeHandle}/${path}` : null;
}

export function ThemeEditor(props: ThemeEditorProps) {
  const t = useTranslate();
  const router = useRouter();
  const columns = useTopOffset();
  const editor = useThemeDocuments(props.themeId, props.documents, props.unsaved.length > 0);
  const { documents, undo, redo } = editor;
  const leave = useLeave();
  useUnsavedChanges(editor.held.length > 0 || editor.unsent, { settle: editor.settle });

  const [tab, setTab] = useState<'sections' | 'settings'>('sections');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [dialog, setDialog] = useState<'create' | 'discard' | 'publish' | null>(null);
  /** What is broken in the theme, once publishing it was refused for that. */
  const [broken, setBroken] = useState<readonly string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [working, startWork] = useTransition();

  const parts = props.documents.filter((document) => document.kind !== 'settings');
  const settingsPath = props.documents.find((document) => document.kind === 'settings')?.path;
  const settings = settingsPath ? documents[settingsPath] : undefined;
  const themeSection = settings?.sections[0];

  // The keys people already know. A field keeps its own undo while it is typed in.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const address = (query: { readonly template?: string; readonly resource?: string }) =>
    `/store/${props.storeHandle}/themes/editor?${new URLSearchParams({ theme: props.themeId, ...query }).toString()}`;

  const go = async (query: Readonly<Record<string, string>>) => {
    await editor.settle();
    leave(() => router.push(address({ template: props.templatePath, ...query })));
  };

  const edit = async (path: string, action: Readonly<Record<string, unknown>>) => {
    const key = (sectionId: string, blockId: string | null) => `${sectionId}/${blockId ?? ''}`;
    const before = new Set(
      documents[path]?.sections.flatMap((section) => [
        key(section.id, null),
        ...section.blocks.map((block) => key(section.id, block.id)),
      ]),
    );
    const sections = await editor.edit(path, action);
    // What was just added is what the merchant wants to fill in next.
    for (const section of sections ?? []) {
      const parts = [null, ...section.blocks.map((block) => block.id)];
      const added = parts.find((blockId) => !before.has(key(section.id, blockId)));
      if (added === undefined) continue;
      setSelection({ path, sectionId: section.id, blockId: added });
      return;
    }
  };

  const onPick = useCallback(
    (sectionId: string, blockId: string | null) => {
      const owner = Object.values(documents).find((document) =>
        document.sections.some((section) => section.id === sectionId),
      );
      if (!owner) return;
      setTab('sections');
      setSelection({ path: owner.path, sectionId, blockId });
    },
    [documents],
  );

  const show = ({ path, sectionId, blockId }: Selection) => {
    setTab(path === settingsPath ? 'settings' : 'sections');
    if (path !== settingsPath) setSelection({ path, sectionId, blockId });
  };

  const discard = () =>
    startWork(async () => {
      await editor.settle();
      // Files opened here may have become drafts since the page was loaded.
      const paths = new Set([...props.unsaved, ...props.documents.map((document) => document.path)]);
      for (const path of paths) {
        const result = await discardThemeDraft(props.themeId, path);
        if (!result.ok) {
          setDialog(null);
          editor.report(result);
          return;
        }
      }
      editor.forget();
      // Said to the page's guard first, or the browser asks a second time.
      await new Promise((done) => setTimeout(done, 0));
      // A template that existed only as a draft is gone, and so is its address.
      window.location.assign(
        address(props.unsaved.includes(props.templatePath) ? {} : { template: props.templatePath }),
      );
    });

  const publish = () =>
    startWork(async () => {
      if (!editor.dirty || (await editor.save())) {
        const result = await publishThemeLive(props.storeHandle, props.themeId, broken !== null);
        if (result.ok) {
          window.location.reload();
          return;
        }
        // Asked again, now with what visitors would not see.
        if (hasErrors(result)) {
          setBroken((result.problems ?? []).map((problem) => problemText(t, problem)));
          return;
        }
        editor.report(result);
      }
      setDialog(null);
    });

  const tool = (
    label: string,
    glyph: GlyphName,
    onClick: () => void,
    state: { readonly disabled?: boolean; readonly pressed?: boolean } = {},
  ) => (
    <Button
      size="slim"
      variant="tertiary"
      accessibilityLabel={label}
      onClick={onClick}
      disabled={state.disabled}
      pressed={state.pressed}
    >
      <Glyph name={glyph} />
    </Button>
  );

  return (
    <PreviewRefresh.Provider value={editor.refresh}>
      <style dangerouslySetInnerHTML={{ __html: LAYOUT }} />

      <Box padding="200" borderBlockEndWidth="025" borderColor="border">
        <InlineStack align="space-between" blockAlign="center" gap="200">
          <InlineStack gap="100" blockAlign="center">
            <Button size="slim" url={`/store/${props.storeHandle}/themes`}>
              {t('themes.editor.exit')}
            </Button>
            {(['sections', 'settings'] as const).map((name) => (
              <Button
                key={name}
                size="slim"
                variant="tertiary"
                pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {t(`themes.editor.tab.${name}`)}
              </Button>
            ))}
          </InlineStack>

          <InlineStack gap="200" blockAlign="center">
            <Text as="h1" variant="headingSm">
              {props.themeName}
            </Text>
            <Badge tone={props.live ? 'success' : undefined}>
              {t(props.live ? 'themes.live' : 'themes.library.draft')}
            </Badge>
            <Select
              size="slim"
              label={t('themes.editor.template')}
              labelHidden
              options={props.templates.map((path) => ({
                value: path,
                label: templateLabel(t, path, props.templates),
              }))}
              value={props.templatePath}
              onChange={(template) => void go({ template })}
            />
            {alternateTypes(props.templates).length > 0 ? (
              <Button size="slim" onClick={() => setDialog('create')}>
                {t('themes.editor.createTemplate')}
              </Button>
            ) : null}
          </InlineStack>

          <InlineStack gap="100" blockAlign="center">
            <span role="status">
              <Text as="span" tone="subdued" variant="bodySm">
                {editor.dirty ? t('themes.editor.unsaved') : saved ? t('themes.editor.saved') : ''}
              </Text>
            </span>
            {tool(t('themes.editor.desktop'), 'desktop', () => setDevice('desktop'), {
              pressed: device === 'desktop',
            })}
            {tool(t('themes.editor.mobile'), 'mobile', () => setDevice('mobile'), {
              pressed: device === 'mobile',
            })}
            {tool(t('themes.editor.undo'), 'undo', undo, { disabled: !editor.canUndo || editor.busy })}
            {tool(t('themes.editor.redo'), 'redo', redo, { disabled: !editor.canRedo || editor.busy })}
            {editor.dirty ? (
              <Button size="slim" onClick={() => setDialog('discard')}>
                {t('themes.editor.discard')}
              </Button>
            ) : null}
            {props.live ? null : (
              <Button
                size="slim"
                onClick={() => {
                  setBroken(null);
                  setDialog('publish');
                }}
              >
                {t('themes.publish')}
              </Button>
            )}
            <Button
              size="slim"
              variant="primary"
              disabled={!editor.dirty || editor.conflict}
              onClick={async () => setSaved(await editor.save())}
            >
              {t('themes.editor.save')}
            </Button>
          </InlineStack>
        </InlineStack>
      </Box>

      {editor.conflict ? (
        <Box padding="300">
          <Banner
            tone="warning"
            title={t('themes.editor.conflict')}
            action={{ content: t('themes.editor.reload'), onAction: () => window.location.reload() }}
          >
            <Text as="p">{t('themes.editor.conflictBody')}</Text>
          </Banner>
        </Box>
      ) : editor.failure ? (
        <Box padding="300">
          <Banner
            tone="critical"
            onDismiss={() => editor.report(null)}
            action={
              editor.failure.code === 'held' && editor.held[0]
                ? { content: t('themes.editor.heldShow'), onAction: () => show(editor.held[0]!) }
                : undefined
            }
          >
            <Text as="p">{themeMessage(t, editor.failure)}</Text>
            {(editor.failure.problems ?? []).map((problem) => (
              <Text as="p" variant="bodySm" breakWord key={`${problem.pointer}${problem.detail}`}>
                {problemText(t, problem)}
              </Text>
            ))}
          </Banner>
        </Box>
      ) : null}

      {props.unusable.length > 0 ? (
        <Box padding="300">
          <Banner tone="warning" title={t('themes.editor.unreadable')}>
            <Text as="p">
              {t('themes.editor.unreadableBody', {
                names: props.unusable.map((entry) => entry.type).join(', '),
              })}
            </Text>
          </Banner>
        </Box>
      ) : null}

      <div className="theme-editor" ref={columns}>
        <div className="theme-editor__list">
          {tab === 'settings' ? (
            <SettingsPanel
              document={settings}
              selection={
                settings && themeSection
                  ? { path: settings.path, sectionId: themeSection.id, blockId: null }
                  : null
              }
              held={editor.held}
              onChange={(settingId, value) =>
                settings &&
                themeSection &&
                editor.setSetting(settings.path, themeSection.id, null, settingId, value)
              }
            />
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {props.sampleType ? (
                <>
                  <ResourcePicker
                    type={props.sampleType}
                    from={props.sampleFrom}
                    emptyText={t('themes.editor.previewing.any')}
                    label={t('themes.editor.previewing')}
                    value={props.sample ?? ''}
                    onChange={(resource) => void go({ resource })}
                    browseOnly
                  />
                  <Divider />
                </>
              ) : null}
              {props.editable ? null : (
                <Text as="p" tone="subdued">
                  {t('themes.editor.codeOnly')}
                </Text>
              )}
              {parts.map(({ path, kind, name }) => {
                const document = documents[path];
                return document ? (
                  <SectionTree
                    key={path}
                    document={document}
                    title={kind === 'template' ? t('themes.editor.templateArea') : name}
                    selection={selection}
                    busy={editor.busy || editor.conflict}
                    onSelect={setSelection}
                    onEdit={(action) => void edit(path, action)}
                  />
                ) : null;
              })}
            </div>
          )}
        </div>

        <div className="theme-editor__preview">
          <PreviewPane
            preview={props.preview}
            createUrl={newRecordUrl(props.storeHandle, props.preview.needs)}
            revision={editor.revision}
            device={device}
            busy={editor.busy}
            selection={tab === 'sections' ? selection : null}
            onPick={onPick}
          />
        </div>

        <div
          className="theme-editor__settings"
          data-open={tab === 'sections' && selection !== null ? 'true' : 'false'}
        >
          <div className="theme-editor__close">
            {tool(t('themes.picker.close'), 'close', () => setSelection(null))}
          </div>
          <SettingsPanel
            document={selection ? documents[selection.path] : undefined}
            selection={selection}
            about={props.about}
            // Still open after a conflict: what was typed last is only here, and may be copied.
            held={editor.held}
            onChange={(settingId, value) =>
              selection &&
              editor.setSetting(selection.path, selection.sectionId, selection.blockId, settingId, value)
            }
          />
        </div>
      </div>

      {dialog === 'create' ? (
        <CreateTemplateDialog
          themeId={props.themeId}
          templates={props.templates}
          startingFrom={props.templatePath}
          onClose={() => setDialog(null)}
          onCreated={(template) => {
            setDialog(null);
            void go({ template });
          }}
        />
      ) : null}

      <Modal
        open={dialog === 'discard'}
        destructive
        title={t('themes.editor.discardTitle')}
        onClose={() => setDialog(null)}
        secondaryAction={{ content: t('themes.editor.keepEditing'), onAction: () => setDialog(null) }}
        primaryAction={{ content: t('themes.editor.discard'), loading: working, onAction: discard }}
      >
        {t('themes.editor.discardBody')}
      </Modal>

      <Modal
        open={dialog === 'publish'}
        title={t('themes.library.publishTitle', { name: props.themeName })}
        onClose={() => setDialog(null)}
        secondaryAction={{ content: t('products.archive.cancel'), onAction: () => setDialog(null) }}
        primaryAction={{ content: t(broken ? 'themes.publishAnyway' : 'themes.publish'), loading: working, onAction: publish }}
      >
        <BlockStack gap="300">
          {broken ? <BrokenFiles details={broken} /> : null}
          <Text as="p">{t('themes.library.publishFirst', { name: props.themeName })}</Text>
        </BlockStack>
      </Modal>
    </PreviewRefresh.Provider>
  );
}
