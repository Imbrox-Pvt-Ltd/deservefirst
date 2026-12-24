'use client';

/**
 * Web · components/theme-editor/EditorBar.tsx
 * The editor's top bar: what the side bar shows, which theme and page this is,
 * and what can be done with it.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { Badge, Button, Select, Text, useTranslate } from '@deservefirst/ui';

import { templateLabel } from '../../lib/theme-messages';
import { ActionMenu } from './ActionMenu';
import { alternateTypes } from './CreateTemplateDialog';
import { Glyph } from './glyphs';
import { Tool } from './Tool';

export type Bar = 'sections' | 'settings';

const BARS = [
  { show: 'sections', label: 'themes.editor.tab.sections' },
  { show: 'settings', label: 'themes.editor.tab.settings' },
] as const;

/** An entry of the template list that is not a template. No path starts with a colon. */
const CREATE = ':create';

export function EditorBar({
  exitUrl, themeName, live, templates, templatePath, bar, inspecting, device, status,
  undo, redo, dirty, canSave,
  onBar, onTemplate, onCreateTemplate, onPreview, onShortcuts, onInspect, onDevice, onDiscard, onPublish, onSave,
}: {
  readonly exitUrl: string;
  readonly themeName: string;
  readonly live: boolean;
  readonly templates: readonly string[];
  readonly templatePath: string;
  /** What the side bar shows. Null while it is hidden. */
  readonly bar: Bar | null;
  readonly inspecting: boolean;
  readonly device: 'desktop' | 'mobile';
  readonly status: ReactNode;
  /** Null when there is nothing to undo, or to redo. */
  readonly undo: (() => void) | null;
  readonly redo: (() => void) | null;
  readonly dirty: boolean;
  readonly canSave: boolean;
  readonly onBar: (bar: Bar) => void;
  readonly onTemplate: (path: string) => void;
  readonly onCreateTemplate: () => void;
  readonly onPreview: () => void;
  readonly onShortcuts: () => void;
  readonly onInspect: () => void;
  readonly onDevice: () => void;
  readonly onDiscard: () => void;
  readonly onPublish: () => void;
  readonly onSave: () => void;
}) {
  const t = useTranslate();
  const options = templates.map((path) => ({ value: path, label: templateLabel(t, path, templates) }));
  return (
    <div className="te-bar">
      <div>
        <Button size="slim" variant="tertiary" url={exitUrl}>
          {t('themes.editor.exit')}
        </Button>
        {BARS.map(({ show, label }) => (
          <Tool key={show} label={t(label)} pressed={bar === show} onClick={() => onBar(show)}>
            <Glyph name={show} />
          </Tool>
        ))}
      </div>

      <div>
        <h1 className="df-visually-hidden">{themeName}</h1>
        <div className="te-bar__theme">
          <ActionMenu
            label={t('themes.library.moreFor', { name: themeName })}
            align="start"
            plain="words"
            items={[
              { content: t('themes.library.preview'), onAction: onPreview },
              { content: t('themes.keys.title'), onAction: onShortcuts },
            ]}
          >
            <Text as="span" variant="headingSm" truncate>
              {themeName}
            </Text>
            <Glyph name="open" />
          </ActionMenu>
        </div>
        <Badge tone={live ? 'success' : undefined}>{t(live ? 'themes.editor.active' : 'themes.library.draft')}</Badge>
        <div style={{ flex: '0 1 220px', minWidth: 120 }}>
          <Select
            size="slim"
            label={t('themes.editor.template')}
            labelHidden
            options={
              alternateTypes(templates).length > 0
                ? [...options, { value: CREATE, label: `+ ${t('themes.editor.createTemplate')}` }]
                : options
            }
            value={templatePath}
            onChange={(path) => (path === CREATE ? onCreateTemplate() : onTemplate(path))}
          />
        </div>
      </div>

      <div>
        <span role="status" className="df-visually-hidden">
          {status}
        </span>
        <span aria-hidden="true" className="te-status">
          <Text as="span" tone="subdued" variant="bodySm">
            <span className={dirty ? 'te-status__long' : undefined}>{status}</span>
            {dirty ? <span className="te-status__short">{t('kit.saveBar.short')}</span> : null}
          </Text>
        </span>
        <Tool label={t('themes.editor.inspector')} pressed={inspecting} onClick={onInspect}>
          <Glyph name="inspector" />
        </Tool>
        <Tool label={t('themes.editor.mobile')} pressed={device === 'mobile'} onClick={onDevice}>
          <Glyph name="mobile" />
        </Tool>
        <Tool label={t('themes.editor.undo')} disabled={!undo} onClick={() => undo?.()}>
          <Glyph name="undo" />
        </Tool>
        <Tool label={t('themes.editor.redo')} disabled={!redo} onClick={() => redo?.()}>
          <Glyph name="redo" />
        </Tool>
        {dirty ? (
          <Button size="slim" onClick={onDiscard}>
            {t('themes.editor.discard')}
          </Button>
        ) : null}
        {live ? null : (
          <Button size="slim" onClick={onPublish}>
            {t('themes.publish')}
          </Button>
        )}
        <Button size="slim" variant="primary" disabled={!canSave} onClick={onSave}>
          {t('themes.editor.save')}
        </Button>
      </div>
    </div>
  );
}
