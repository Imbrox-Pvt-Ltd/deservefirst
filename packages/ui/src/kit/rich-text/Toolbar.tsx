'use client';

/**
 * UI · kit/rich-text/Toolbar.tsx
 * The editor's toolbar: one tab stop, arrow keys inside it.
 *
 * Twenty-odd buttons in the tab order would put twenty presses between the
 * title and the text for anybody using a keyboard. So the toolbar follows the
 * standard pattern: Tab reaches it once, the arrows move within it, and it
 * remembers where it was left.
 *
 * A control that cannot act now stays focusable and says so with
 * `aria-disabled`. Removing it from focus would drop somebody's place in the
 * row at the moment they pressed Undo for the last time.
 * Layer: ui.
 */

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { useTranslate } from '../../i18n/provider';
import type { Alignment, BlockTag, EditorState, InlineStyle, TableEdit } from './dom';
import { RichTextIcon, type RichTextIconName } from './icons';

export type ToolbarCommand =
  | 'bold' | 'italic' | 'underline' | 'ul' | 'ol' | 'indent' | 'outdent' | 'quote'
  | 'link' | 'image' | 'video' | 'table' | 'clear' | 'undo' | 'redo' | 'source';

export interface ToolbarProps {
  readonly state: EditorState;
  readonly controls: string;
  readonly disabled: boolean;
  readonly source: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** False when nothing can supply an image, so there is no button that opens nothing. */
  readonly hasImages: boolean;
  readonly onCommand: (command: ToolbarCommand) => void;
  readonly onBlock: (tag: BlockTag) => void;
  readonly onAlign: (value: Alignment) => void;
  readonly onColor: (property: InlineStyle, value: string | null) => void;
  readonly onTable: (edit: TableEdit) => void;
}

const BLOCK_OPTIONS: readonly BlockTag[] = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre'];
const ALIGNMENTS: readonly Alignment[] = ['left', 'center', 'right', 'justify'];
const TABLE_EDITS: readonly TableEdit[] = [
  'rowAfter', 'columnAfter', 'rowDelete', 'columnDelete', 'tableDelete',
];
/** Dark enough to read as text and light enough to sit behind it, in pairs. */
const SWATCHES: Readonly<Record<InlineStyle, readonly string[]>> = {
  color: ['#1f2429', '#5c6670', '#b3261e', '#a64b00', '#7a5c00', '#0f6b3f', '#1a5fd0', '#6b3fa0'],
  'background-color': ['#ffffff', '#e8eaed', '#fbd9d5', '#fde3c8', '#fdf0b8', '#d3f1e0', '#d6e6fd', '#e8dcf7'],
};

const isMac = (): boolean =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function Toolbar(props: ToolbarProps) {
  const { state, disabled, source, onCommand } = props;
  const t = useTranslate();
  const row = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState('block');
  const [colors, setColors] = useState(false);

  /** The one tab stop. Falls back when the remembered control is not drawn. */
  const available = source
    ? 'source'
    : (current.startsWith('table:') && !state.inTable) ||
        (current.startsWith('image:') && !state.onImage) || (/^(color|background-color):/.test(current) && !colors)
      ? 'block'
      : current;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && colors) {
      event.preventDefault();
      setColors(false);
      row.current?.querySelector<HTMLElement>('[data-tool="color"]')?.focus();
      return;
    }
    const tools = Array.from(row.current?.querySelectorAll<HTMLElement>('[data-tool]') ?? []);
    const at = tools.indexOf(event.target as HTMLElement);
    if (at === -1) return;
    const to =
      event.key === 'ArrowRight' ? (at + 1) % tools.length
      : event.key === 'ArrowLeft' ? (at - 1 + tools.length) % tools.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? tools.length - 1
      : -1;
    if (to === -1) return;
    event.preventDefault();
    tools[to]!.focus();
  };

  const stop = (id: string) => ({
    'data-tool': id,
    tabIndex: available === id ? 0 : -1,
    onFocus: () => setCurrent(id),
  });

  const button = (
    id: string,
    icon: RichTextIconName,
    label: string,
    act: () => void,
    options: { pressed?: boolean; off?: boolean; keys?: string; expanded?: boolean } = {},
  ): ReactNode => {
    const off = disabled || Boolean(options.off);
    const shown = options.keys
      ?.replace('Mod', isMac() ? '⌘' : 'Ctrl')
      .replace('Shift', isMac() ? '⇧' : 'Shift');
    return (
      <button
        key={id}
        type="button"
        className="df-rte__tool"
        aria-label={label}
        // The server cannot know the keyboard, so its first answer may differ.
        suppressHydrationWarning
        title={shown ? `${label} (${shown})` : label}
        aria-pressed={options.pressed}
        aria-expanded={options.expanded}
        aria-disabled={off || undefined}
        aria-keyshortcuts={options.keys?.replace('Mod', isMac() ? 'Meta' : 'Control')}
        // Keeps the selection in the text while the pointer presses a button.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (off ? undefined : act())}
        {...stop(id)}
      >
        <RichTextIcon name={icon} />
      </button>
    );
  };

  const command = (
    id: ToolbarCommand,
    options: { pressed?: boolean; off?: boolean; keys?: string } = {},
  ) => button(id, id, t(`richtext.${id}`), () => onCommand(id), options);

  const group = (name: string, children: ReactNode) => (
    <div role="group" aria-label={t(name)} className="df-rte__group">
      {children}
    </div>
  );

  return (
    <div
      ref={row}
      role="toolbar"
      aria-label={t('richtext.toolbar')}
      aria-controls={props.controls}
      className="df-rte__toolbar"
      onKeyDown={onKeyDown}
    >
      {source ? null : (
        <>
          <select
            className="df-rte__style"
            aria-label={t('richtext.style')}
            value={state.block}
            disabled={disabled}
            onChange={(event) => props.onBlock(event.target.value as BlockTag)}
            {...stop('block')}
          >
            {BLOCK_OPTIONS.map((tag) => (
              <option key={tag} value={tag}>
                {t(`richtext.style.${tag}`)}
              </option>
            ))}
          </select>
          {group('richtext.group.format', (
            <>
              {command('bold', { pressed: state.bold, keys: 'Mod+B' })}
              {command('italic', { pressed: state.italic, keys: 'Mod+I' })}
              {command('underline', { pressed: state.underline, keys: 'Mod+U' })}
              {button('color', 'color', t('richtext.color'), () => setColors((open) => !open), {
                expanded: colors,
              })}
            </>
          ))}
          {group('richtext.group.align', ALIGNMENTS.map((value) =>
            button(`align:${value}`, value, t(`richtext.align.${value}`), () => props.onAlign(value), {
              pressed: state.alignment === value,
            }),
          ))}
          {group('richtext.group.lists', (
            <>
              {command('ul', { pressed: state.list === 'ul', keys: 'Mod+Shift+8' })}
              {command('ol', { pressed: state.list === 'ol', keys: 'Mod+Shift+7' })}
              {command('outdent', { off: state.list === null })}
              {command('indent', { off: !state.canIndent })}
              {command('quote', { pressed: state.quote })}
            </>
          ))}
          {group('richtext.group.insert', (
            <>
              {command('link', { pressed: state.link !== null, keys: 'Mod+K' })}
              {props.hasImages ? command('image') : null}
              {command('video')}
              {command('table', { off: state.inTable })}
            </>
          ))}
          {group('richtext.group.edit', (
            <>
              {command('clear', { keys: 'Mod+\\' })}
              {command('undo', { off: !props.canUndo, keys: 'Mod+Z' })}
              {command('redo', { off: !props.canRedo, keys: 'Mod+Shift+Z' })}
            </>
          ))}
        </>
      )}
      {command('source', { pressed: source })}

      {state.onImage && !source ? (
        <div role="group" aria-label={t('richtext.group.image')} className="df-rte__panel">
          <button
            type="button"
            className="df-rte__text-tool"
            aria-disabled={disabled || undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => (disabled ? undefined : onCommand('image'))}
            {...stop('image:details')}
          >
            {t('richtext.image.edit')}
          </button>
          <span className="df-rte__note">{t('richtext.image.hint')}</span>
        </div>
      ) : null}

      {state.inTable && !source ? (
        <div role="group" aria-label={t('richtext.group.table')} className="df-rte__panel">
          {TABLE_EDITS.map((edit) => {
            const off = disabled || (edit !== 'tableDelete' && !state.plainTable);
            return (
              <button
                key={edit}
                type="button"
                className="df-rte__text-tool"
                aria-disabled={off || undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => (off ? undefined : props.onTable(edit))}
                {...stop(`table:${edit}`)}
              >
                {t(`richtext.table.${edit}`)}
              </button>
            );
          })}
          {state.plainTable ? null : (
            <span className="df-rte__note">{t('richtext.table.merged')}</span>
          )}
        </div>
      ) : null}

      {colors && !source ? (
        <div className="df-rte__panel">
          {(['color', 'background-color'] as const)
            .map((property) => ({ property, name: t(`richtext.${property}`) }))
            .map(({ property, name }) => (
            <div key={property} role="group" aria-label={name} className="df-rte__swatches">
              <span className="df-rte__note" aria-hidden="true">{name}</span>
              {SWATCHES[property].map((value) => (
                <button
                  key={value}
                  type="button"
                  className="df-rte__swatch"
                  style={{ background: value }}
                  aria-label={t('richtext.color.use', { value })}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => props.onColor(property, value)}
                  {...stop(`${property}:${value}`)}
                />
              ))}
              <input
                type="color"
                className="df-rte__picker"
                aria-label={t('richtext.color.custom')}
                defaultValue={SWATCHES[property][0]}
                onChange={(event) => props.onColor(property, event.target.value)}
                {...stop(`${property}:custom`)}
              />
              <button
                type="button"
                className="df-rte__text-tool"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => props.onColor(property, null)}
                {...stop(`${property}:none`)}
              >
                {t('richtext.color.none')}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
