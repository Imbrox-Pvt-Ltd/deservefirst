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
 *
 * It is one row at every width. What has no room is in the menu at its end; the
 * stylesheet alone decides which, and the menu lists what is not drawn.
 * Layer: ui.
 */

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { useMenu } from '../../components/use-menu';
import { useTranslate } from '../../i18n/provider';
import type { Alignment, EditorState, InlineStyle, TableEdit, TextStyle } from './dom';
import { RichTextIcon, type RichTextIconName } from './icons';

/** How much of the toolbar a field offers: a setting of one line needs less than a post. */
export type RichTextTools = 'all' | 'short' | 'inline';

export type ToolbarCommand =
  | 'bold' | 'italic' | 'underline' | 'ul' | 'ol' | 'indent' | 'outdent'
  | 'link' | 'image' | 'video' | 'table' | 'clear' | 'undo' | 'redo' | 'source';

export interface ToolbarProps {
  readonly state: EditorState;
  readonly controls: string;
  readonly disabled: boolean;
  readonly source: boolean;
  readonly tools: RichTextTools;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** False when nothing can supply an image, so there is no button that opens nothing. */
  readonly hasImages: boolean;
  readonly onCommand: (command: ToolbarCommand) => void;
  readonly onBlock: (style: TextStyle) => void;
  readonly onAlign: (value: Alignment) => void;
  readonly onColor: (property: InlineStyle, value: string | null) => void;
  readonly onTable: (edit: TableEdit) => void;
}

const STYLES: readonly TextStyle[] = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'quote', 'pre'];
const ALIGNMENTS: readonly Alignment[] = ['left', 'center', 'right', 'justify'];
const TABLE_EDITS: readonly TableEdit[] = [
  'rowBefore', 'rowAfter', 'columnBefore', 'columnAfter', 'rowDelete', 'columnDelete', 'tableDelete',
];
/** Dark enough to read as text and light enough to sit behind it, in pairs. */
const SWATCHES: Readonly<Record<InlineStyle, readonly string[]>> = {
  color: ['#1f2429', '#5c6670', '#b3261e', '#a64b00', '#7a5c00', '#0f6b3f', '#1a5fd0', '#6b3fa0'],
  'background-color': ['#ffffff', '#e8eaed', '#fbd9d5', '#fde3c8', '#fdf0b8', '#d3f1e0', '#d6e6fd', '#e8dcf7'],
};

/** The order in which tools leave the row as it narrows: 1 goes first, 3 only where it is as narrow as a phone. */
const FOLDS: Readonly<Record<string, 1 | 2 | 3>> = {
  source: 1, clear: 1, outdent: 1, indent: 1,
  align: 2, video: 2, table: 2, undo: 2, redo: 2,
  underline: 3, color: 3, ul: 3, ol: 3, image: 3,
};
const foldClass = (level: number | undefined): string => (level ? ` df-rte__fold${level}` : '');
const isDrawn = (element: Element | null | undefined): boolean => Boolean(element?.getClientRects().length);

interface Tool {
  readonly id: string;
  readonly icon: RichTextIconName;
  readonly label: string;
  readonly group: string;
  readonly off: boolean;
  readonly pressed?: boolean;
  readonly act: () => void;
}

const isMac = (): boolean =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function Toolbar(props: ToolbarProps) {
  const { state, disabled, source, tools, onCommand } = props;
  const all = tools === 'all';
  const styled = tools !== 'inline';
  const t = useTranslate();
  const row = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(tools === 'inline' ? 'bold' : 'block');
  /** Which row of choices is open under the toolbar. */
  const [open, setOpen] = useState<'color' | 'align' | null>(null);
  const colors = open === 'color';
  const alignments = open === 'align';
  /** The tools that are not drawn, while the menu that offers them is open. */
  const [folded, setFolded] = useState<readonly string[] | null>(null);
  const more = useMenu(folded !== null, () => setFolded(null));
  const menuId = useId();
  const find = (id: string) => row.current?.querySelector<HTMLElement>(`[data-tool="${id}"]`);
  /** A tool, or the menu that holds it now. */
  const place = (id: string) => (isDrawn(find(id)) ? id : 'more');

  // The tab stop must be something that is drawn, or Tab would miss the toolbar.
  useEffect(() => {
    const toolbar = row.current;
    if (!toolbar || typeof ResizeObserver === 'undefined') return undefined;
    let width = toolbar.clientWidth;
    const watch = new ResizeObserver(() => {
      if (toolbar.clientWidth === width) return;
      width = toolbar.clientWidth;
      setFolded(null);
      setCurrent((id) => {
        const tool = toolbar.querySelector(`[data-tool="${id}"]`);
        if (!tool || isDrawn(tool)) return id;
        return isDrawn(toolbar.querySelector('[data-tool="more"]')) ? 'more' : styled ? 'block' : 'bold';
      });
    });
    watch.observe(toolbar);
    return () => watch.disconnect();
  }, [styled]);

  /** The one tab stop. Falls back when the remembered control is not drawn. */
  const available = source
    ? 'source'
    : (current.startsWith('table:') && !state.inTable) ||
        (current.startsWith('image:') && !state.onImage) || (/^(color|background-color):/.test(current) && !colors) ||
        (current.startsWith('align:') && !alignments)
      ? (styled ? 'block' : 'bold')
      : current;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(null);
      find(place(open))?.focus();
      return;
    }
    const tools = Array.from(row.current?.querySelectorAll<HTMLElement>('[data-tool]') ?? []).filter(isDrawn);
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

  /** What the row could draw, in its order. Filled as it is drawn, read by the menu after it. */
  const offered: Tool[] = [];
  let inGroup = '';

  const button = (
    id: string,
    icon: RichTextIconName,
    label: string,
    act: () => void,
    options: { pressed?: boolean; off?: boolean; keys?: string; expanded?: boolean } = {},
  ): ReactNode => {
    const off = disabled || Boolean(options.off);
    offered.push({ id, icon, label, group: inGroup, off, pressed: options.pressed, act });
    const shown = options.keys
      ?.replace('Mod', isMac() ? '⌘' : 'Ctrl')
      .replace('Shift', isMac() ? '⇧' : 'Shift');
    return (
      <button
        key={id}
        type="button"
        // While the text is shown as HTML its button is the only one, so it stays.
        className={`df-rte__tool${options.expanded === undefined ? '' : ' df-rte__tool--opens'}${id === 'source' ? ' df-rte__tool--last' : ''}${source ? '' : foldClass(FOLDS[id])}`}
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
  ) => button(id, id, t(id === 'video' ? 'richtext.video.add' : `richtext.${id}`), () => onCommand(id), options);

  /** `fold` is where the last of its tools leaves the row. */
  const group = (name: string, draw: () => ReactNode, fold?: 1 | 2 | 3) => {
    inGroup = name;
    return (
      <div role="group" aria-label={t(name)} className={`df-rte__group${foldClass(fold)}`}>
        {draw()}
      </div>
    );
  };

  /** Gives the focus back first, so what the tool opens can take it. */
  const choose = (tool: Tool) => {
    setFolded(null);
    find('more')?.focus();
    tool.act();
  };
  const menu = (tools: readonly Tool[]) =>
    tools.map((tool, at) => (
      <button
        key={tool.id}
        type="button"
        role={tool.pressed === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={tool.pressed}
        aria-disabled={tool.off || undefined}
        className={`df-menu__item${at > 0 && tools[at - 1]!.group !== tool.group ? ' df-menu__item--group' : ''}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (tool.off ? undefined : choose(tool))}
      >
        <RichTextIcon name={tool.icon} />
        <span>{tool.label}</span>
        {tool.pressed ? <span className="df-menu__tick"><Icon name="check" size={16} /></span> : null}
      </button>
    ));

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
          {styled ? <select
            className="df-rte__style"
            aria-label={t('richtext.style')}
            value={state.quote ? 'quote' : state.block}
            disabled={disabled}
            onChange={(event) => props.onBlock(event.target.value as TextStyle)}
            {...stop('block')}
          >
            {STYLES.map((tag) => (
              <option key={tag} value={tag}>
                {t(`richtext.style.${tag}`)}
              </option>
            ))}
          </select> : null}
          {group('richtext.group.format', () => (
            <>
              {command('bold', { pressed: state.bold, keys: 'Mod+B' })}
              {command('italic', { pressed: state.italic, keys: 'Mod+I' })}
              {styled ? command('underline', { pressed: state.underline, keys: 'Mod+U' }) : null}
              {all ? button('color', 'color', t('richtext.color'), () => setOpen(colors ? null : 'color'), {
                expanded: colors,
              }) : null}
            </>
          ))}
          {all ? group('richtext.group.align', () => button(
            // Shows how the text stands now, so nobody opens it only to find out.
            'align', state.alignment, t('richtext.group.align'),
            () => setOpen(alignments ? null : 'align'), { expanded: alignments },
          ), 2) : null}
          {group('richtext.group.insert', () => (
            <>
              {command('link', { pressed: state.link !== null, keys: 'Mod+K' })}
              {all && props.hasImages ? command('image') : null}
              {all ? command('video') : null}
              {all ? command('table', { off: state.inTable }) : null}
            </>
          ))}
          {styled ? group('richtext.group.lists', () => (
            <>
              {command('ul', { pressed: state.list === 'ul', keys: 'Mod+Shift+8' })}
              {command('ol', { pressed: state.list === 'ol', keys: 'Mod+Shift+7' })}
              {all ? command('outdent', { off: state.list === null }) : null}
              {all ? command('indent', { off: !state.canIndent }) : null}
            </>
          ), 3) : null}
          {all ? group('richtext.group.edit', () => (
            <>
              {command('clear', { keys: 'Mod+\\' })}
              {command('undo', { off: !props.canUndo, keys: 'Mod+Z' })}
              {command('redo', { off: !props.canRedo, keys: 'Mod+Shift+Z' })}
            </>
          ), 2) : null}
        </>
      )}
      {all ? (inGroup = '', command('source', { pressed: source })) : null}
      {styled && !source ? (
        <div className={`df-menu df-rte__more${all ? '' : ' df-rte__more--late'}`} ref={more}>
          <button
            type="button"
            className="df-rte__tool"
            aria-label={t('richtext.more')}
            title={t('richtext.more')}
            aria-haspopup="menu"
            aria-expanded={folded !== null}
            aria-controls={folded ? menuId : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setFolded(folded ? null : offered.map(({ id }) => id).filter((id) => !isDrawn(find(id))))}
            {...stop('more')}
          >
            <Icon name="more" size={20} />
          </button>
          {folded ? (
            <div id={menuId} role="menu" aria-label={t('richtext.more')} className="df-menu__list df-menu__list--end">
              {menu(offered.filter(({ id }) => folded.includes(id)))}
            </div>
          ) : null}
        </div>
      ) : null}

      {all && state.onImage && !source ? (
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

      {all && state.inTable && !source ? (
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

      {alignments && !source ? (
        <div role="group" aria-label={t('richtext.group.align')} className="df-rte__panel">
          {ALIGNMENTS.map((value) =>
            button(`align:${value}`, value, t(`richtext.align.${value}`), () => {
              props.onAlign(value);
              setOpen(null);
              // The choice that was pressed is gone; the button that opened it is not.
              setCurrent(place('align'));
            }, { pressed: state.alignment === value }),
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
