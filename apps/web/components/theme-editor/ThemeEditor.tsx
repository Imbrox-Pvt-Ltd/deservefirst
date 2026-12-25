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
import { useCallback, useContext, useState, useTransition } from 'react';

import { storePaths } from '@deservefirst/contracts';
import {
  Banner,
  BlockStack,
  Box,
  Divider,
  Modal,
  Text,
  useTranslate,
  useWindowTitle,
} from '@deservefirst/ui';

import { discardThemeDraft } from '../../app/actions/theme-editor';
import { publishThemeLive } from '../../app/actions/theme-library';
import { openThemePreview } from '../../lib/open-theme-preview';
import { AUDIENCE, hasErrors, problemText, themeMessage, type Audience } from '../../lib/theme-messages';
import { BrokenFiles } from './BrokenFiles';
import { CreateTemplateDialog } from './CreateTemplateDialog';
import { EditorBar, type Bar } from './EditorBar';
import { PreviewRefresh } from './FileSetting';
import { EditorPlace } from './EditorFrame';
import { Glyph } from './glyphs';
import { LAYOUT, useTopOffset } from './layout';
import { PreviewPane, type PreviewTarget } from './PreviewPane';
import { ResourcePicker } from './ResourcePicker';
import { SectionTree } from './SectionTree';
import { SettingsPanel } from './SettingsPanel';
import { useShortcuts } from './shortcuts';
import { ShortcutsDialog } from './ShortcutsDialog';
import { Splitter } from './Splitter';
import { Tool } from './Tool';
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
  /** Who sees a theme once it is live, when that is not everybody. */
  readonly audience?: Audience | null;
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

  useWindowTitle(t('themes.editor.window', { name: props.themeName }), useContext(EditorPlace));
  const [tab, setTab] = useState<Bar>('sections');
  /** The side bar can be put away, to see the page at its full width. */
  const [barOpen, setBarOpen] = useState(true);
  const [inspecting, setInspecting] = useState(true);
  /** Sections somebody opened or closed. The rest are as their file starts. */
  const [unfolded, setUnfolded] = useState<Readonly<Record<string, boolean>>>({});
  const [picked, setSelection] = useState<Selection | null>(null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [dialog, setDialog] = useState<'create' | 'discard' | 'publish' | 'keys' | null>(null);
  /** What is broken in the theme, once publishing it was refused for that. */
  const [broken, setBroken] = useState<readonly string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [working, startWork] = useTransition();

  const parts = props.documents.filter((document) => document.kind !== 'settings');
  const settingsPath = props.documents.find((document) => document.kind === 'settings')?.path;
  const settings = settingsPath ? documents[settingsPath] : undefined;
  const themeSection = settings?.sections[0];

  // What was removed, or undone, is chosen no longer.
  const chosenIn = picked ? documents[picked.path]?.sections.find((section) => section.id === picked.sectionId) : undefined;
  const chosen = picked?.blockId ? chosenIn?.blocks.find((block) => block.id === picked.blockId) : chosenIn;
  const selection = chosen ? picked : null;

  const partKey = (path: string, sectionId: string) => `${path}/${sectionId}`;
  const isOpen = (path: string, kind: OpenDocument['kind'], sectionId: string) =>
    unfolded[partKey(path, sectionId)] ?? kind === 'template';
  const unfold = (path: string, sectionId: string, open: boolean) =>
    setUnfolded((all) => ({ ...all, [partKey(path, sectionId)]: open }));
  const unfoldAll = (open: boolean) =>
    setUnfolded(
      Object.fromEntries(
        parts.flatMap(({ path }) => (documents[path]?.sections ?? []).map(({ id }) => [partKey(path, id), open])),
      ),
    );
  const choose = useCallback((next: Selection) => {
    setTab('sections');
    setBarOpen(true);
    setSelection(next);
    // Its own section opens, or the block that was chosen would not be seen.
    if (next.blockId) setUnfolded((all) => ({ ...all, [`${next.path}/${next.sectionId}`]: true }));
  }, []);

  const address = (query: { readonly template?: string; readonly resource?: string }) =>
    `${storePaths.themeEditor(props.storeHandle, props.themeId)}?${new URLSearchParams(query).toString()}`;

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
      const added = [null, ...section.blocks.map((block) => block.id)].find((blockId) => !before.has(key(section.id, blockId)));
      if (added === undefined) continue;
      choose({ path, sectionId: section.id, blockId: added });
      break;
    }
    return sections !== null;
  };

  const onPick = useCallback(
    (sectionId: string, blockId: string | null) => {
      const owner = Object.values(documents).find((document) =>
        document.sections.some((section) => section.id === sectionId),
      );
      if (!owner) return;
      choose({ path: owner.path, sectionId, blockId });
    },
    [choose, documents],
  );

  const show = ({ path, sectionId, blockId }: Selection) => {
    if (path !== settingsPath) return choose({ path, sectionId, blockId });
    setTab('settings');
    setBarOpen(true);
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

  const save = async () => {
    if (editor.dirty && !editor.conflict) setSaved(await editor.save());
  };
  const preview = async () => {
    const refused = await openThemePreview(props.themeId);
    if (refused) editor.report(refused);
  };
  /** Pressed again, the button puts the side bar away. */
  const showBar = (next: Bar) => {
    setBarOpen(!barOpen || tab !== next);
    setTab(next);
  };

  /** Every row of the list that can be seen, from top to bottom. */
  const visible = parts.flatMap(({ path, kind }) =>
    (documents[path]?.sections ?? []).flatMap((section): Selection[] => [
      { path, sectionId: section.id, blockId: null },
      ...(isOpen(path, kind, section.id)
        ? section.blocks.map((block) => ({ path, sectionId: section.id, blockId: block.id }))
        : []),
    ]),
  );
  const beside = (by: -1 | 1) => {
    if (visible.length === 0) return;
    const at = visible.findIndex(
      (row) => row.path === selection?.path && row.sectionId === selection.sectionId && row.blockId === selection.blockId,
    );
    choose(visible[at === -1 ? (by === 1 ? 0 : visible.length - 1) : Math.max(0, Math.min(at + by, visible.length - 1))]!);
    setTimeout(() => columns.current?.querySelector('.te-row[data-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
  };
  const canEdit = !editor.busy && !editor.conflict;
  const onChosen = (section: Readonly<Record<string, unknown>>, block: Readonly<Record<string, unknown>>) => {
    if (!selection || !canEdit) return;
    const { path, sectionId, blockId } = selection;
    void edit(path, blockId ? { ...block, sectionId, blockId } : { ...section, sectionId });
  };
  const removeChosen = () => onChosen({ kind: 'remove_section' }, { kind: 'remove_block' });

  const canUndo = editor.canUndo && !editor.busy;
  const canRedo = editor.canRedo && !editor.busy;
  useShortcuts({
    undo: () => canUndo && undo(),
    redo: () => canRedo && redo(),
    save: () => void save(),
    help: () => setDialog('keys'),
    inspector: () => setInspecting((on) => !on),
    device: () => setDevice((now) => (now === 'mobile' ? 'desktop' : 'mobile')),
    sections: () => showBar('sections'),
    settings: () => showBar('settings'),
    toggle: () => {
      const disabled = chosen?.disabled !== true;
      onChosen({ kind: 'toggle_section', disabled }, { kind: 'toggle_block', disabled });
    },
    remove: removeChosen,
    previous: () => beside(-1),
    next: () => beside(1),
    open: () =>
      columns.current
        ?.querySelector<HTMLElement>('.theme-editor__settings :is(input, select, textarea, [contenteditable="true"], [role="group"] button)')
        ?.focus(),
    expand: () => unfoldAll(true),
    collapse: () => unfoldAll(false),
  });

  return (
    <PreviewRefresh.Provider value={editor.refresh}>
      <style dangerouslySetInnerHTML={{ __html: LAYOUT }} />

      <EditorBar
        exitUrl={`/store/${props.storeHandle}/themes`}
        themeName={props.themeName}
        live={props.live}
        templates={props.templates}
        templatePath={props.templatePath}
        bar={barOpen ? tab : null}
        inspecting={inspecting}
        device={device}
        status={editor.dirty ? t('themes.editor.unsaved') : saved ? t('themes.editor.saved') : ''}
        undo={canUndo ? undo : null}
        redo={canRedo ? redo : null}
        dirty={editor.dirty}
        canSave={editor.dirty && !editor.conflict}
        onBar={showBar}
        onTemplate={(template) => void go({ template })}
        onCreateTemplate={() => setDialog('create')}
        onPreview={() => void preview()}
        onShortcuts={() => setDialog('keys')}
        onInspect={() => setInspecting((on) => !on)}
        onDevice={() => setDevice(device === 'mobile' ? 'desktop' : 'mobile')}
        onDiscard={() => setDialog('discard')}
        onPublish={() => {
          setBroken(null);
          setDialog('publish');
        }}
        onSave={() => void save()}
      />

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

      <div className="theme-editor" ref={columns} data-bar={barOpen} data-chosen={tab === 'sections' && selection !== null}>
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
                    busy={!canEdit}
                    isOpen={(sectionId) => isOpen(path, kind, sectionId)}
                    onOpen={(sectionId, open) => unfold(path, sectionId, open)}
                    onSelect={choose}
                    onEdit={(action) => edit(path, action)}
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
            inspecting={inspecting}
            onPick={onPick}
          />
        </div>

        <Splitter columns={columns} />

        <div className="theme-editor__settings">
          <div className="theme-editor__close">
            <Tool small label={t('themes.picker.close')} onClick={() => setSelection(null)}>
              <Glyph name="close" />
            </Tool>
          </div>
          <SettingsPanel
            document={selection ? documents[selection.path] : undefined}
            selection={selection}
            about={props.about}
            // Still open after a conflict: what was typed last is only here, and may be copied.
            held={editor.held}
            onRemove={canEdit ? removeChosen : undefined}
            onChange={(settingId, value) =>
              selection &&
              editor.setSetting(selection.path, selection.sectionId, selection.blockId, settingId, value)
            }
          />
        </div>
      </div>

      {dialog === 'keys' ? <ShortcutsDialog onClose={() => setDialog(null)} /> : null}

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
          {props.audience ? <Text as="p">{t(AUDIENCE[props.audience])}</Text> : null}
        </BlockStack>
      </Modal>
    </PreviewRefresh.Provider>
  );
}
