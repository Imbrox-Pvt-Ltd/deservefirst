'use client';

/**
 * Web · components/theme-editor/SectionTree.tsx
 * The sections of one file, top to bottom, each with its blocks inside.
 *
 * Rows are dragged within their own list: a section within its file, a block
 * within its section. Every move is also there for a keyboard, and is said.
 * Layer: web.
 */

import { useRef, useState } from 'react';

import { Text, useTranslate } from '@deservefirst/ui';

import { AddPicker } from './AddPicker';
import { PartRow } from './PartRow';
import {
  partLabel, type EditorBlock, type EditorSection, type OpenDocument, type SectionSchemaSummary, type Selection,
} from './types';
import { useReorder } from './use-reorder';

type Action = Readonly<Record<string, unknown>>;

interface Common {
  readonly path: string;
  readonly selection: Selection | null;
  readonly busy: boolean;
  readonly onSelect: (selection: Selection) => void;
  /** Whether the server took it. */
  readonly onEdit: (action: Action) => Promise<boolean>;
}

/** Blocks a merchant can add. The rest are placed by other means. */
const offeredBy = (schema: SectionSchemaSummary | undefined) =>
  (schema?.blocks ?? []).filter((block) => !block.type.startsWith('@'));

/** Whether a section can take one more block of this type. */
export function hasRoom(schema: SectionSchemaSummary | undefined, blocks: readonly EditorBlock[], type: string): boolean {
  if (schema?.max_blocks !== undefined && blocks.length >= schema.max_blocks) return false;
  const limit = schema?.blocks?.find((block) => block.type === type)?.limit;
  return limit === undefined || blocks.filter((block) => block.type === type).length < limit;
}

export function SectionTree({
  document: file,
  title,
  isOpen,
  onOpen,
  ...common
}: Omit<Common, 'path'> & {
  readonly document: OpenDocument;
  readonly title: string;
  readonly isOpen: (sectionId: string) => boolean;
  readonly onOpen: (sectionId: string, open: boolean) => void;
}) {
  const t = useTranslate();
  const root = useRef<HTMLElement>(null);
  const [said, setSaid] = useState('');
  const { sections, schemas, path } = file;
  const { selection, busy, onSelect, onEdit } = common;
  const nameOf = (section: EditorSection) => partLabel(section, schemas[section.type]?.name);

  /** Says where something went, and keeps the keyboard on it. */
  const moved = (place: string, name: string, position: number, total: number) => {
    setSaid(t('themes.editor.moved', { name, position, total }));
    setTimeout(() => root.current?.querySelector<HTMLElement>(`[data-handle="${CSS.escape(place)}"]`)?.focus());
  };
  const move = async (from: number, to: number) => {
    const section = sections[from];
    if (section && (await onEdit({ kind: 'move_section', sectionId: section.id, toIndex: to }))) {
      moved(section.id, nameOf(section), to + 1, sections.length);
    }
  };
  const rows = useReorder(sections.length, (from, to) => void move(from, to));

  return (
    <section aria-label={title} ref={root}>
      <div style={{ padding: '4px 4px 6px' }}>
        <Text as="h2" variant="headingSm">
          {title}
        </Text>
      </div>
      <p role="status" className="df-visually-hidden">
        {said}
      </p>
      <div ref={rows.list}>
        {sections.map((section, index) => {
          const schema = schemas[section.type];
          const sectionId = section.id;
          const inside = section.blocks.length > 0 || offeredBy(schema).length > 0;
          const open = inside && isOpen(sectionId);
          const mark = rows.mark(index);
          return (
            <div key={sectionId} data-part className="te-part" data-lifted={rows.held === index}>
              {mark ? <span aria-hidden className="te-part__mark" style={{ [mark]: -1 }} /> : null}
              <PartRow
                name={nameOf(section)}
                hidden={section.disabled}
                selected={selection?.path === path && selection.sectionId === sectionId && selection.blockId === null}
                busy={busy}
                first={index === 0}
                last={index === sections.length - 1}
                open={open}
                place={sectionId}
                handle={rows.handle(index)}
                canDuplicate
                onOpen={inside ? () => onOpen(sectionId, !open) : undefined}
                onSelect={() => onSelect({ path, sectionId, blockId: null })}
                onStep={(by) => void move(index, index + by)}
                onCancelDrag={rows.cancel}
                onToggle={() => void onEdit({ kind: 'toggle_section', sectionId, disabled: !section.disabled })}
                onRename={(name) => void onEdit({ kind: 'rename', sectionId, name })}
                onDuplicate={() => void onEdit({ kind: 'duplicate_section', sectionId })}
                onRemove={() => void onEdit({ kind: 'remove_section', sectionId })}
              />
              {open ? <Blocks {...common} path={path} section={section} schema={schema} onMoved={moved} /> : null}
            </div>
          );
        })}
      </div>

      {file.addable.length > 0 ? (
        <AddPicker
          label={t('themes.editor.addSectionTo')}
          search={t('themes.add.searchSections')}
          disabled={busy}
          items={file.addable.flatMap(({ type, name, presets = [] }) =>
            // Several starting points are several things to choose from.
            presets.length > 1
              ? presets.map((presetName) => ({
                  key: `${type}/${presetName}`,
                  name: presetName,
                  ...(presetName === name ? {} : { of: name }),
                  onAdd: () => void onEdit({ kind: 'add_section', sectionType: type, presetName }),
                }))
              : [{ key: type, name, onAdd: () => void onEdit({ kind: 'add_section', sectionType: type }) }],
          )}
        />
      ) : null}
    </section>
  );
}

function Blocks({
  path, section, schema, selection, busy, onSelect, onEdit, onMoved,
}: Common & {
  readonly section: EditorSection;
  readonly schema: SectionSchemaSummary | undefined;
  readonly onMoved: (place: string, name: string, position: number, total: number) => void;
}) {
  const t = useTranslate();
  const { blocks, id: sectionId } = section;
  const offered = offeredBy(schema);
  const nameOf = (block: EditorBlock) => partLabel(block, schema?.blocks?.find(({ type }) => type === block.type)?.name);

  const move = async (from: number, to: number) => {
    const block = blocks[from];
    if (block && (await onEdit({ kind: 'move_block', sectionId, blockId: block.id, toIndex: to }))) {
      onMoved(`${sectionId}/${block.id}`, nameOf(block), to + 1, blocks.length);
    }
  };
  const rows = useReorder(blocks.length, (from, to) => void move(from, to));
  const full = schema?.max_blocks !== undefined && blocks.length >= schema.max_blocks;

  return (
    <div className="te-blocks">
      <div ref={rows.list}>
        {blocks.map((block, index) => {
          const target = { sectionId, blockId: block.id };
          const mark = rows.mark(index);
          return (
            <div key={block.id} data-part className="te-part" data-lifted={rows.held === index}>
              {mark ? <span aria-hidden className="te-part__mark" style={{ [mark]: -1 }} /> : null}
              <PartRow
                name={nameOf(block)}
                hidden={block.disabled === true}
                selected={selection?.path === path && selection.sectionId === sectionId && selection.blockId === block.id}
                busy={busy}
                first={index === 0}
                last={index === blocks.length - 1}
                place={`${sectionId}/${block.id}`}
                handle={rows.handle(index)}
                canDuplicate={hasRoom(schema, blocks, block.type)}
                onSelect={() => onSelect({ path, ...target })}
                onStep={(by) => void move(index, index + by)}
                onCancelDrag={rows.cancel}
                onToggle={() => void onEdit({ kind: 'toggle_block', ...target, disabled: block.disabled !== true })}
                onRename={(name) => void onEdit({ kind: 'rename', ...target, name })}
                onDuplicate={() => void onEdit({ kind: 'duplicate_block', ...target })}
                onRemove={() => void onEdit({ kind: 'remove_block', ...target })}
              />
            </div>
          );
        })}
      </div>
      {offered.length > 0 ? (
        <AddPicker
          label={t('themes.editor.addBlockTo')}
          search={t('themes.add.searchBlocks')}
          disabled={busy}
          full={full ? t('themes.add.full', { max: schema?.max_blocks ?? 0 }) : undefined}
          items={offered.map((block) => ({
            key: block.type,
            name: block.name ?? block.type,
            full: !hasRoom(schema, blocks, block.type),
            onAdd: () => void onEdit({ kind: 'add_block', sectionId, blockType: block.type }),
          }))}
        />
      ) : null}
    </div>
  );
}
