'use client';

/**
 * Web · components/theme-editor/PartRow.tsx
 * One section or block in the editor's list.
 *
 * The handle is one control for both ways of moving: drag it, or focus it and
 * use the arrow keys. The menu moves too, for a screen that has neither.
 * Layer: web.
 */

import { useRef, useState, type HTMLAttributes } from 'react';

import { Icon, Text, useTranslate } from '@deservefirst/ui';

import { ActionMenu } from './ActionMenu';
import { Glyph } from './glyphs';
import { Tool } from './Tool';

export interface PartRowProps {
  readonly name: string;
  readonly hidden: boolean;
  readonly selected: boolean;
  readonly busy: boolean;
  readonly first: boolean;
  readonly last: boolean;
  /** Whether what is inside is shown. */
  readonly open?: boolean;
  /** Finds the handle again after a move. */
  readonly place: string;
  readonly handle: HTMLAttributes<HTMLButtonElement>;
  readonly canDuplicate: boolean;
  /** Absent for what holds nothing. */
  readonly onOpen?: () => void;
  readonly onSelect: () => void;
  readonly onStep: (by: -1 | 1) => void;
  readonly onCancelDrag: () => void;
  readonly onToggle: () => void;
  readonly onRename: (name: string) => void;
  readonly onDuplicate: () => void;
  readonly onRemove: () => void;
}

export function PartRow({
  name, hidden, selected, busy, first, last, open, place, handle, canDuplicate,
  onOpen, onSelect, onStep, onCancelDrag, onToggle, onRename, onDuplicate, onRemove,
}: PartRowProps) {
  const t = useTranslate();
  const row = useRef<HTMLDivElement>(null);
  const [writing, setWriting] = useState<string | null>(null);

  const focusName = () => setTimeout(() => row.current?.querySelector<HTMLElement>('.te-row__name')?.focus());
  /** Taking the box away also takes the focus from it, which is no second answer. */
  const answered = useRef(false);
  const write = () => {
    answered.current = false;
    setWriting(name);
  };
  const keep = () => {
    if (answered.current) return;
    answered.current = true;
    const next = writing?.trim() ?? '';
    setWriting(null);
    if (next !== '' && next !== name) onRename(next);
  };

  return (
    <div
      ref={row}
      className="te-row"
      data-selected={selected}
      data-hidden={hidden}
      onContextMenu={(event) => {
        if (writing !== null) return;
        event.preventDefault();
        row.current?.querySelector<HTMLElement>('[aria-haspopup="menu"][aria-expanded="false"]')?.click();
      }}
    >
      {onOpen ? (
        <Tool small label={t(open ? 'themes.editor.collapse' : 'themes.editor.expand', { name })} aria-expanded={open} onClick={onOpen}>
          <Glyph name={open ? 'open' : 'closed'} />
        </Tool>
      ) : (
        <span style={{ width: 26, flex: 'none' }} />
      )}
      {writing !== null ? (
        <input
          className="te-row__input"
          aria-label={t('themes.editor.partName')}
          value={writing}
          maxLength={100}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setWriting(event.target.value)}
          onBlur={keep}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              keep();
              focusName();
            }
            if (event.key === 'Escape') {
              answered.current = true;
              setWriting(null);
              focusName();
            }
          }}
        />
      ) : (
        <>
          <button type="button" className="te-row__name" aria-pressed={selected} onClick={onSelect}>
            <Text as="span" variant="bodyMd" truncate>
              {name}
            </Text>
            {hidden ? (
              <span role="img" aria-label={t('themes.editor.hidden')} style={{ flex: 'none' }}>
                <Glyph name="hidden" />
              </span>
            ) : null}
          </button>
          <div className="te-row__tools">
            <ActionMenu
              label={t('themes.library.moreFor', { name })}
              disabled={busy}
              plain="icon"
              items={[
                { content: t('themes.library.rename'), onAction: write },
                { content: t('themes.library.duplicate'), disabled: !canDuplicate, onAction: onDuplicate },
                { content: t('themes.editor.up'), disabled: first, onAction: () => onStep(-1) },
                { content: t('themes.editor.down'), disabled: last, onAction: () => onStep(1) },
              ]}
            >
              <Glyph name="more" />
            </ActionMenu>
            <Tool small label={t('themes.picker.remove', { name })} disabled={busy} onClick={onRemove}>
              <Glyph name="bin" />
            </Tool>
            <Tool small label={t(hidden ? 'themes.editor.show' : 'themes.editor.hide', { name })} disabled={busy} onClick={onToggle}>
              <Glyph name={hidden ? 'hidden' : 'shown'} />
            </Tool>
            <Tool
              small
              className="te-row__handle"
              label={t('themes.editor.drag', { name })}
              data-handle={place}
              {...handle}
              onKeyDown={(event) => {
                if (event.key === 'Escape') onCancelDrag();
                const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
                if (by === 0 || event.shiftKey) return;
                event.preventDefault();
                if (!busy && !(by === -1 ? first : last)) onStep(by);
              }}
            >
              <Icon name="drag" />
            </Tool>
          </div>
        </>
      )}
    </div>
  );
}
