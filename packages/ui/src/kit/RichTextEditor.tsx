'use client';

/**
 * UI · kit/RichTextEditor.tsx
 * The body editor: what you see is what is stored.
 *
 * The version before this one was a textarea of markup, chosen because a
 * browser's own editing surface emits markup the sanitiser removes, and a
 * toolbar that loses its work on save is worse than none. This one is a real
 * editing surface that keeps that promise a different way: it never lets the
 * browser format. Every command is this kit's own DOM edit (`rich-text/dom`),
 * every paste is reduced first (`rich-text/paste`), and what `onChange` receives
 * has been through the server's sanitiser with the server's profile.
 *
 * `onChange` fires for an EDIT, never for opening. A body written elsewhere is
 * left byte for byte as it was until somebody changes it.
 * Layer: ui.
 */

import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type ClipboardEvent, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode,
} from 'react';

import { imageStyleFor, readImageLayout, sanitiseRichText } from '@deservefirst/contracts';

import { useTranslate } from '../i18n/provider';
import { BlockStack } from './Stack';
import { Text } from './Text';
import { useMissingPictures } from './rich-text/missing-pictures';
import {
  IDLE_STATE, applyInlineStyle, applyMark, clearFormatting, closest, deleteSelection, editTable,
  ensureBlocks, ensureTail, imageIn, indentList, insertHtml, isEmptyBlock, neighbourCell, outdentList,
  readState, removeLink, setAlignment, setBlock, setInlineStyle, setLink, tableHtml, toggleList,
  toggleMark, setStyle, withBracket,
  type BlockTag, type Bracket, type EditorState, type InlineStyle, type Mark,
} from './rich-text/dom';
import {
  ImageDialog, LinkDialog, TableDialog, linkAddress, markup,
} from './rich-text/dialogs';
import { EditHistory } from './rich-text/history';
import { CLIPBOARD_MARK, cleanPastedHtml, htmlFromText } from './rich-text/paste';
import { fromEditable, stripBrowserStyles, toEditable } from './rich-text/serialise';
import { Toolbar, type RichTextTools, type ToolbarCommand } from './rich-text/Toolbar';
import { VideoDialog, type RichTextVideoPickerProps } from './rich-text/VideoDialog';

export type { RichTextVideo, RichTextVideoPickerProps } from './rich-text/VideoDialog';

export interface RichTextImage {
  readonly url: string;
  readonly alt: string;
}

/** What an image chooser is handed. It renders its own dialog. */
export interface RichTextImagePickerProps {
  readonly onSelect: (image: RichTextImage) => void;
  readonly onClose: () => void;
}

export interface RichTextEditorProps {
  readonly label: string;
  /** For a screen that already says it above. */
  readonly labelHidden?: boolean;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly disabled?: boolean;
  readonly helpText?: string;
  readonly error?: string;
  /**
   * Draws the chooser for "insert image". The kit does not know where a store
   * keeps its files, so the screen supplies this; without it there is no image
   * button at all.
   */
  readonly renderImagePicker?: (props: RichTextImagePickerProps) => ReactNode;
  /** The same, for a video from the store's own files. Without it only a link can be added. */
  readonly renderVideoPicker?: (props: RichTextVideoPickerProps) => ReactNode;
  /**
   * `short` has styles, marks, lists and links; `inline` has bold, italic and
   * links. What is already in the text stays as it is, whatever is offered.
   */
  readonly tools?: RichTextTools;
}

type Dialog = 'link' | 'image' | 'image-details' | 'video' | 'table' | null;
type Pending = Partial<Record<Mark, boolean>> & Partial<Record<InlineStyle, string | null>>;

const MARKS: readonly Mark[] = ['bold', 'italic', 'underline'];

export function RichTextEditor({
  label, labelHidden = false, value, onChange, disabled = false, helpText, error,
  renderImagePicker, renderVideoPicker, tools = 'all',
}: RichTextEditorProps) {
  const t = useTranslate();
  const id = useId();
  const surface = useRef<HTMLDivElement>(null);
  const history = useRef(new EditHistory());
  /** The last value this editor produced, to tell an edit from a reset. */
  const emitted = useRef<string | null>(null);
  const lastRange = useRef<Range | null>(null);
  /** Formatting asked for with nothing selected; the next typed text gets it. */
  const pending = useRef<Pending>({});
  /** An input method is building a word: the caret moves, but nobody moved it. */
  const composing = useRef(false);
  const image = useRef<HTMLImageElement | null>(null);
  /** A dialog has been answered, and its answer is not carried out yet. */
  const leaving = useRef(false);

  const [state, setState] = useState<EditorState>(IDLE_STATE);
  const [steps, setSteps] = useState({ undo: false, redo: false });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [source, setSource] = useState(false);
  const [empty, setEmpty] = useState(value === '');
  const [notice, setNotice] = useState('');
  /**
   * Not editable until this code is running. A browser shows the server's page
   * before its scripts arrive, and words typed into it then were thrown away.
   */
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const embedLabel = useCallback(
    (title: string) => (title ? t('richtext.video.named', { title }) : t('richtext.video')),
    [t],
  );
  const latest = useRef({ onChange, embedLabel });
  latest.current = { onChange, embedLabel };

  // --- reading the document ----------------------------------------------------

  const currentRange = useCallback((): Range | null => {
    const root = surface.current;
    const selection = document.getSelection();
    if (!root || !selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return root.contains(range.commonAncestorContainer) ? range : null;
  }, []);

  const refresh = useCallback(() => {
    const root = surface.current;
    if (!root) return;
    setSteps({ undo: history.current.canUndo, redo: history.current.canRedo });
    setEmpty(isEmptyBlock(root) && root.children.length <= 1);
    const range = currentRange() ?? lastRange.current;
    if (!range || !root.contains(range.commonAncestorContainer)) return;
    const asked = pending.current;
    setState({
      ...readState(root, range),
      ...Object.fromEntries(MARKS.filter((name) => asked[name] !== undefined).map((name) => [name, asked[name]])),
    });
  }, [currentRange]);

  const load = useCallback((html: string) => {
    const root = surface.current;
    if (!root) return;
    root.innerHTML = toEditable(html, latest.current.embedLabel);
    ensureTail(root);
    lastRange.current = null;
    pending.current = {};
  }, []);

  /** Reports the document after an edit, and records the step. */
  const commit = useCallback((typing: boolean) => {
    const root = surface.current;
    if (!root) return;
    history.current.record(root, currentRange(), typing);
    const html = fromEditable(root);
    if (html !== emitted.current) {
      emitted.current = html;
      latest.current.onChange(html);
    }
    refresh();
  }, [currentRange, refresh]);

  useLayoutEffect(() => {
    if (source || value === emitted.current) return;
    // A new value from outside: another record, a discard, a restored version.
    emitted.current = value;
    load(value);
    if (surface.current) history.current.reset(surface.current);
    refresh();
  }, [value, source, load, refresh]);

  // --- changing the document ---------------------------------------------------

  const select = (range: Range) => {
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    lastRange.current = range.cloneRange();
  };

  /** The selection to act on, restored when a dialog or a menu took the focus. */
  const target = (): Range => {
    const root = surface.current!;
    const live = currentRange();
    root.focus({ preventScroll: true });
    if (live) return live;
    const saved = lastRange.current;
    if (saved && root.contains(saved.commonAncestorContainer)) {
      select(saved);
      return saved;
    }
    const range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(false);
    select(range);
    return range;
  };

  const edit = (operate: (bracket: Bracket) => void) => {
    const root = surface.current;
    if (!root || disabled) return;
    const range = target();
    history.current.place(root, range);
    select(withBracket(root, range, operate));
    commit(false);
  };

  const insert = (html: string) => {
    const root = surface.current;
    if (!root || disabled || html === '') return;
    const range = target();
    history.current.place(root, range);
    select(insertHtml(root, range, toEditable(html, embedLabel)));
    commit(false);
  };

  const mark = (name: Mark) => {
    const root = surface.current;
    if (!root || disabled) return;
    const range = target();
    if (range.collapsed) {
      // Remembered so that a selection event still on its way is not taken for a move.
      lastRange.current = range.cloneRange();
      pending.current[name] = !(pending.current[name] ?? readState(root, range)[name]);
      refresh();
      return;
    }
    edit((bracket) => void toggleMark(bracket, name));
  };

  const color = (property: InlineStyle, next: string | null) => {
    if (disabled) return;
    const range = target();
    if (range.collapsed) {
      lastRange.current = range.cloneRange();
      pending.current[property] = next;
      return;
    }
    edit((bracket) => void setInlineStyle(bracket, property, next));
  };

  const step = (direction: -1 | 1) => {
    const root = surface.current;
    if (!root || disabled) return;
    root.focus({ preventScroll: true });
    const range = history.current.move(root, direction);
    if (!range) return;
    pending.current = {};
    select(range);
    const html = fromEditable(root);
    emitted.current = html;
    onChange(html);
    refresh();
  };

  const toggleSource = () => {
    if (!source) {
      setSource(true);
      return;
    }
    // Back to the surface with what the server will keep, not what was typed.
    const kept = sanitiseRichText(value, 'staffContent');
    setSource(false);
    load(kept.html);
    if (surface.current) history.current.record(surface.current, null, false);
    emitted.current = kept.html;
    if (kept.html !== value) onChange(kept.html);
    setNotice(
      kept.removed.length > 0 ? t('richtext.source.removed', { removed: kept.removed.join(', ') }) : '',
    );
    refresh();
  };

  const command = (name: ToolbarCommand) => {
    setNotice('');
    switch (name) {
      case 'bold': case 'italic': case 'underline': return mark(name);
      case 'ul': case 'ol': return edit((bracket) => toggleList(bracket, name));
      case 'indent': return edit(indentList);
      case 'outdent': return edit(outdentList);
      case 'clear':
        pending.current = {};
        return edit(clearFormatting);
      case 'undo': return step(-1);
      case 'redo': return step(1);
      case 'source': return toggleSource();
      default:
        lastRange.current = (currentRange() ?? lastRange.current)?.cloneRange() ?? null;
        return setDialog(name);
    }
  };

  // --- what the browser does by itself -------------------------------------------

  const handlers = useRef({ mark, step });
  handlers.current = { mark, step };

  useEffect(() => {
    // Without this Enter makes a `<div>`, which reads as no paragraph at all.
    // Firefox takes it only while something on the page can be edited.
    if (ready && !disabled) document.execCommand('defaultParagraphSeparator', false, 'p');
  }, [ready, disabled]);

  useEffect(() => {
    const root = surface.current;
    if (!root) return;
    const applyPending = (nodes: readonly Node[]) => {
      const asked = pending.current;
      pending.current = {};
      for (const name of MARKS) {
        if (asked[name] !== undefined) applyMark(root, nodes, name, asked[name]!);
      }
      for (const property of ['color', 'background-color'] as const) {
        if (asked[property] !== undefined) applyInlineStyle(root, nodes, property, asked[property]!);
      }
    };

    const caretAfter = (node: Text) => {
      const caret = document.createRange();
      caret.setStart(node, node.data.length);
      caret.collapse(true);
      select(caret);
    };

    /** Inserts text carrying the formatting that was asked for ahead of it. */
    const insertPending = (text: string) => {
      const range = currentRange();
      if (!range) return;
      const node = document.createTextNode(text);
      const after = withBracket(root, range, ({ start }) => {
        start.before(node);
        for (const filler of Array.from(start.parentElement?.querySelectorAll('br') ?? [])) {
          if (start.parentElement?.textContent === text) filler.remove();
        }
        applyPending([node]);
      });
      // Joining neighbours may have absorbed the node; the range still knows where.
      if (node.isConnected && node.data !== '') caretAfter(node);
      else select(after);
      commit(true);
    };

    const beforeInput = (event: InputEvent) => {
      switch (event.inputType) {
        case 'historyUndo': case 'historyRedo':
          event.preventDefault();
          handlers.current.step(event.inputType === 'historyUndo' ? -1 : 1);
          return;
        case 'formatBold': case 'formatItalic': case 'formatUnderline':
          event.preventDefault();
          handlers.current.mark(event.inputType.slice(6).toLowerCase() as Mark);
          return;
        case 'insertText':
          if (event.data && !event.isComposing && Object.keys(pending.current).length > 0) {
            event.preventDefault();
            insertPending(event.data);
            return;
          }
          break;
        default:
          // Any other formatting the browser offers is one the save would lose.
          if (event.inputType.startsWith('format')) {
            event.preventDefault();
            return;
          }
      }
      const range = currentRange();
      if (range && range.commonAncestorContainer === root && range.collapsed) {
        select(withBracket(root, range, () => undefined));
      }
    };

    const input = (event: Event) => {
      const { inputType, isComposing } = event as InputEvent;
      if (isComposing) return;
      if (inputType?.startsWith('delete') || inputType === 'insertParagraph') stripBrowserStyles(root);
      if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
        // Formatting asked for on this line is still wanted on the next one.
        lastRange.current = currentRange()?.cloneRange() ?? null;
      }
      commit(inputType === 'insertText' || Boolean(inputType?.startsWith('delete')));
    };

    const compose = () => {
      composing.current = true;
    };

    const composed = (event: CompositionEvent) => {
      composing.current = false;
      const range = currentRange();
      const node = range?.startContainer;
      // An input method cannot be intercepted, so its text is marked afterwards.
      if (range && event.data && Object.keys(pending.current).length > 0 && node?.nodeType === 3) {
        const text = node as Text;
        const from = range.startOffset - event.data.length;
        if (from >= 0) {
          const run = from > 0 ? text.splitText(from) : text;
          if (event.data.length < run.data.length) run.splitText(event.data.length);
          applyPending([run]);
          caretAfter(run);
        }
      }
      commit(true);
    };

    const selectionChange = () => {
      const range = currentRange();
      if (!range) return;
      const before = lastRange.current;
      const same =
        before &&
        before.startContainer === range.startContainer && before.startOffset === range.startOffset &&
        before.endContainer === range.endContainer && before.endOffset === range.endOffset;
      if (same) return;
      if (!composing.current) pending.current = {};
      lastRange.current = range.cloneRange();
      refresh();
    };

    root.addEventListener('beforeinput', beforeInput);
    root.addEventListener('input', input);
    root.addEventListener('compositionstart', compose);
    root.addEventListener('compositionend', composed);
    document.addEventListener('selectionchange', selectionChange);
    return () => {
      root.removeEventListener('beforeinput', beforeInput);
      root.removeEventListener('input', input);
      root.removeEventListener('compositionstart', compose);
      root.removeEventListener('compositionend', composed);
      document.removeEventListener('selectionchange', selectionChange);
    };
  }, [commit, currentRange, refresh]);

  // --- keys, clipboard, pointer ---------------------------------------------------

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const root = surface.current;
    const range = currentRange();
    if (!root || !range || disabled) return;
    const { key, code, shiftKey, altKey } = event;

    if (altKey && key === 'F10') {
      event.preventDefault();
      root.closest('.df-rte')?.querySelector<HTMLElement>('[data-tool][tabindex="0"]')?.focus();
      return;
    }

    // AltGr types characters on many layouts and reports itself as Ctrl+Alt.
    if ((event.metaKey || event.ctrlKey) && !event.getModifierState('AltGraph')) {
      const run = (action: () => void) => {
        event.preventDefault();
        action();
      };
      if (altKey) {
        const digit = /^Digit([0-6])$/.exec(code)?.[1];
        if (digit && tools !== 'inline') run(() => edit((bracket) => setBlock(bracket, (digit === '0' ? 'p' : `h${digit}`) as BlockTag)));
        return;
      }
      if (shiftKey && tools === 'inline' && /^Digit[78]$/.test(code)) return event.preventDefault();
      if (shiftKey && code === 'Digit7') return run(() => command('ol'));
      if (shiftKey && code === 'Digit8') return run(() => command('ul'));
      switch (key.toLowerCase()) {
        case 'b': return shiftKey ? undefined : run(() => mark('bold'));
        case 'i': return shiftKey ? undefined : run(() => mark('italic'));
        case 'u': return shiftKey ? undefined : run(() => (tools === 'inline' ? undefined : mark('underline')));
        case 'k': return shiftKey ? undefined : run(() => command('link'));
        case '\\': return run(() => command('clear'));
        case 'z': return run(() => step(shiftKey ? 1 : -1));
        case 'y': return run(() => step(1));
        default: return;
      }
    }

    if (key === 'Tab') {
      /**
       * Tab acts only where there is something for it to do. In plain text, and
       * at either end of a table, it moves on: an editor that swallowed every
       * Tab would be one a keyboard user could enter and never leave.
       */
      const cell = neighbourCell(range.startContainer, root, shiftKey);
      if (cell) {
        event.preventDefault();
        const inside = document.createRange();
        inside.selectNodeContents(cell);
        if (isEmptyBlock(cell)) inside.collapse(true);
        select(inside);
        refresh();
        return;
      }
      const now = readState(root, range);
      if (!now.inTable && now.list && (shiftKey || now.canIndent)) {
        event.preventDefault();
        edit(shiftKey ? outdentList : indentList);
      }
      return;
    }

    if (key === 'Enter' && !shiftKey && range.collapsed) {
      // An empty item in a nested list is how somebody goes back up a level. Browsers
      // do it differently, and not all of them well.
      const item = closest(range.startContainer, root, ['LI']);
      if (item && item.parentElement?.parentElement?.tagName === 'LI' && isEmptyBlock(item)) {
        event.preventDefault();
        edit(outdentList);
        return;
      }
      // An empty line at the end of a quote is how somebody says they are done.
      const paragraph = closest(range.startContainer, root, ['P']);
      const quote = paragraph?.parentElement;
      if (paragraph && quote?.tagName === 'BLOCKQUOTE' && !paragraph.nextElementSibling && isEmptyBlock(paragraph)) {
        event.preventDefault();
        edit(() => {
          quote.after(paragraph);
          if (!quote.firstElementChild) quote.remove();
        });
      }
    }
  };

  const onCopy = (event: ClipboardEvent<HTMLDivElement>, cut: boolean) => {
    const root = surface.current;
    const range = currentRange();
    if (!root || !range || range.collapsed) return;
    const holder = document.createElement('div');
    holder.append(range.cloneContents());
    // A selection inside one run is copied without the formatting around it.
    const { commonAncestorContainer: common } = range;
    for (
      let at = common.nodeType === 1 ? (common as HTMLElement) : common.parentElement;
      at && at !== root && ['STRONG', 'B', 'EM', 'I', 'U', 'S', 'A', 'SPAN', 'CODE'].includes(at.tagName);
      at = at.parentElement
    ) {
      const wrapper = at.cloneNode(false) as HTMLElement;
      wrapper.append(...Array.from(holder.childNodes));
      holder.append(wrapper);
    }
    event.preventDefault();
    event.clipboardData.setData('text/html', `<div ${CLIPBOARD_MARK}>${fromEditable(holder)}</div>`);
    event.clipboardData.setData('text/plain', document.getSelection()?.toString() ?? '');
    if (cut && !disabled) {
      select(deleteSelection(root, range));
      commit(false);
    }
  };

  const take = (data: DataTransfer, plainOnly = false) => {
    const html = plainOnly ? '' : data.getData('text/html');
    const text = data.getData('text/plain');
    setNotice('');

    if (html) {
      const cleaned = cleanPastedHtml(html);
      insert(cleaned.html);
      if (cleaned.droppedImages > 0) setNotice(t('richtext.paste.images', { count: cleaned.droppedImages }));
      return;
    }
    if (text) {
      const range = target();
      const address = /^(https?:\/\/|mailto:)\S+$/i.test(text.trim()) ? linkAddress(text) : null;
      if (address && !range.collapsed) {
        edit((bracket) => setLink(bracket, { href: address, newTab: false }, ''));
      } else {
        insert(htmlFromText(text));
      }
      return;
    }
    if (data.files.length > 0) setNotice(t('richtext.paste.files'));
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const inCode = closest(currentRange()?.startContainer ?? null, event.currentTarget, ['PRE']);
    if (!disabled) take(event.clipboardData, inCode !== null);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    const page = document as Document & {
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    const position = page.caretPositionFromPoint?.(event.clientX, event.clientY);
    const range = position
      ? document.createRange()
      : page.caretRangeFromPoint?.(event.clientX, event.clientY);
    if (position && range) range.setStart(position.offsetNode, position.offset);
    if (range && surface.current?.contains(range.startContainer)) select(range);
    take(event.dataTransfer);
  };

  const onDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    const node = event.target as HTMLElement;
    if (node.tagName !== 'IMG' || disabled) return;
    image.current = node as HTMLImageElement;
    setDialog('image-details');
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const node = event.target as HTMLElement;
    // A link in the text is something to edit, not somewhere to go.
    if (node.closest('a')) event.preventDefault();
    if (node.tagName === 'IMG' || node.classList.contains('df-rte__embed')) {
      const range = document.createRange();
      range.selectNode(node);
      select(range);
      refresh();
    }
  };

  /**
   * Runs once the dialog has gone, because the surface cannot take focus before.
   *
   * A closing dialog gives focus back to where it was. Where a click on a tool
   * leaves focus in the text, that is the text, and the browser puts the caret
   * at its start. So the place is held here and put back first.
   *
   * A picker says what was chosen and then that it has closed. Only the first
   * counts: the second would put the caret back in front of what was inserted.
   */
  const afterDialog = (act: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    const held = lastRange.current?.cloneRange();
    setDialog(null);
    requestAnimationFrame(() => {
      leaving.current = false;
      const root = surface.current;
      if (!root) return;
      if (held && root.contains(held.commonAncestorContainer)) {
        root.focus({ preventScroll: true });
        select(held);
      }
      act();
    });
  };
  const closeDialog = () => {
    image.current = null;
    afterDialog(() => void target());
  };

  /** The one image the selection holds, so its button edits rather than inserts. */
  const selectedImage = (): HTMLImageElement | null => {
    const range = currentRange() ?? lastRange.current;
    return range ? imageIn(range) : null;
  };

  // --- drawing --------------------------------------------------------------------

  const willRemove = useMemo(
    () => (source ? sanitiseRichText(value, 'staffContent').removed : []),
    [source, value],
  );
  const { styles: missing } = useMissingPictures(surface, `${id}-surface`, [
    t('richtext.image.missing'), t('richtext.image.missing.readers'),
  ]);
  const describedBy = [helpText ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ');

  return (
    <BlockStack gap="100">
      <span id={`${id}-label`} className={labelHidden ? 'df-visually-hidden' : 'df-rte__label'}>{label}</span>

      <div className={`df-rte${error ? ' df-rte--error' : ''}${disabled ? ' df-rte--disabled' : ''}`}>
        <Toolbar
          state={state}
          controls={source ? `${id}-source` : `${id}-surface`}
          disabled={disabled}
          source={source}
          tools={tools}
          canUndo={steps.undo}
          canRedo={steps.redo}
          hasImages={renderImagePicker !== undefined}
          onCommand={(name) => {
            const chosen = name === 'image' ? selectedImage() : null;
            if (chosen) {
              image.current = chosen;
              setDialog('image-details');
            } else {
              command(name);
            }
          }}
          onBlock={(style) => edit((bracket) => setStyle(bracket, style))}
          onAlign={(next) => edit((bracket) => setAlignment(bracket, next))}
          onColor={color}
          onTable={(change) => edit((bracket) => editTable(bracket, change))}
        />

        <div
          ref={surface}
          id={`${id}-surface`}
          role="textbox"
          aria-multiline="true"
          aria-labelledby={`${id}-label`}
          aria-describedby={describedBy || undefined}
          aria-invalid={error ? true : undefined}
          aria-disabled={disabled || undefined}
          contentEditable={ready && !disabled}
          suppressContentEditableWarning
          spellCheck
          hidden={source}
          className={`df-rte__surface${tools === 'all' ? '' : ` df-rte__surface--${tools}`}`}
          data-placeholder={empty ? t('richtext.placeholder') : undefined}
          onKeyDown={onKeyDown}
          onCopy={(event) => onCopy(event, false)}
          onCut={(event) => onCopy(event, true)}
          onPaste={onPaste}
          onDrop={onDrop}
          onDragStart={(event) => event.preventDefault()}
          onClick={onClick}
          onDoubleClick={onDoubleClick}
          onFocus={() => {
            if (surface.current && !surface.current.firstElementChild) ensureBlocks(surface.current);
          }}
        />

        {missing ? <style>{missing}</style> : null}

        {source ? (
          <textarea
            id={`${id}-source`}
            className="df-rte__source"
            aria-label={t('richtext.source.label', { label })}
            aria-describedby={describedBy || undefined}
            value={value}
            disabled={disabled}
            spellCheck={false}
            rows={16}
            onChange={(event) => {
              emitted.current = event.target.value;
              onChange(event.target.value);
            }}
          />
        ) : null}
      </div>

      {helpText ? (
        <span id={`${id}-help`}>
          <Text as="span" tone="subdued" variant="bodySm">{helpText}</Text>
        </span>
      ) : null}
      {error ? (
        <span id={`${id}-error`}>
          <Text as="span" tone="critical" variant="bodySm">{error}</Text>
        </span>
      ) : null}
      <div role="status">
        {notice || willRemove.length > 0 ? (
          <Text as="p" tone="caution" variant="bodySm">
            {willRemove.length > 0
              ? t('richtext.source.willRemove', { removed: willRemove.join(', ') })
              : notice}
          </Text>
        ) : null}
      </div>

      {dialog === 'link' ? (
        <LinkDialog
          initial={state.link}
          askText={state.link === null && (lastRange.current?.collapsed ?? true)}
          onClose={closeDialog}
          onSubmit={(link, text) => afterDialog(() => edit((bracket) => setLink(bracket, link, text)))}
          onRemove={() => afterDialog(() => edit(removeLink))}
        />
      ) : null}
      {dialog === 'video' ? (
        <VideoDialog
          renderVideoPicker={renderVideoPicker}
          renderImagePicker={renderImagePicker}
          onClose={closeDialog}
          onSubmit={(html) => afterDialog(() => insert(`<p>${html}</p>`))}
        />
      ) : null}
      {dialog === 'table' ? (
        <TableDialog
          onClose={closeDialog}
          onSubmit={(rows, columns, header) => afterDialog(() => insert(tableHtml(rows, columns, header)))}
        />
      ) : null}
      {dialog === 'image' && renderImagePicker
        ? renderImagePicker({
            onClose: closeDialog,
            onSelect: (chosen) =>
              afterDialog(() =>
                insert(markup('img', { src: chosen.url, alt: chosen.alt })),
              ),
          })
        : null}
      {dialog === 'image-details' && image.current ? (
        <ImageDialog
          initial={{
            alt: image.current.alt,
            width: image.current.getAttribute('width') ?? '',
            layout: readImageLayout(image.current.getAttribute('style') ?? ''),
          }}
          onClose={closeDialog}
          onSubmit={({ alt, width, layout }) => {
            const node = image.current;
            node?.setAttribute('alt', alt);
            const style = imageStyleFor(layout);
            if (style === '') node?.removeAttribute('style');
            else node?.setAttribute('style', style);
            if (width !== (node?.getAttribute('width') ?? '')) {
              if (width === '') node?.removeAttribute('width');
              else node?.setAttribute('width', width);
              // A height from the old size would distort the picture at the new one.
              node?.removeAttribute('height');
            }
            closeDialog();
            commit(false);
          }}
          onRemove={() => {
            image.current?.remove();
            closeDialog();
            commit(false);
          }}
        />
      ) : null}
    </BlockStack>
  );
}
