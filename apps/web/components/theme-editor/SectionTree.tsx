'use client';

/**
 * Web · components/theme-editor/SectionTree.tsx
 * The sections of one file, top to bottom, with the open one's blocks inside.
 *
 * Arrows rather than dragging. They work from a keyboard and on a phone, and
 * every move lands where it says.
 * Layer: web.
 */

import {
  Badge,
  BlockStack,
  Button,
  InlineStack,
  RADIUS,
  SPACE,
  Text,
  color,
  useTranslate,
} from '@deservefirst/ui';

import { ActionMenu, type MenuItem } from './ActionMenu';
import { Glyph, type GlyphName } from './glyphs';
import type { OpenDocument, Selection } from './types';

export function SectionTree({
  document,
  title,
  selection,
  busy,
  onSelect,
  onEdit,
}: {
  readonly document: OpenDocument;
  readonly title: string;
  readonly selection: Selection | null;
  readonly busy: boolean;
  readonly onSelect: (selection: Selection) => void;
  readonly onEdit: (action: Readonly<Record<string, unknown>>) => void;
}) {
  const t = useTranslate();
  const { sections, schemas, path } = document;

  return (
    <section aria-label={title}>
      <BlockStack gap="100">
        <Text as="h2" variant="headingSm">
          {title}
        </Text>

        {sections.map((section, index) => {
          const schema = schemas[section.type];
          const sectionId = section.id;
          const here = selection?.path === path && selection.sectionId === sectionId;
          const offered = (schema?.blocks ?? []).filter((block) => !block.type.startsWith('@'));
          const full = schema?.max_blocks !== undefined && section.blocks.length >= schema.max_blocks;

          return (
            <div key={sectionId}>
              <Row
                name={schema?.name ?? section.type}
                hidden={section.disabled}
                selected={here && selection.blockId === null}
                busy={busy}
                first={index === 0}
                last={index === sections.length - 1}
                onSelect={() => onSelect({ path, sectionId, blockId: null })}
                onMove={(by) => onEdit({ kind: 'move_section', sectionId, toIndex: index + by })}
                onToggle={() =>
                  onEdit({ kind: 'toggle_section', sectionId, disabled: !section.disabled })
                }
                more={[
                  {
                    content: t('themes.editor.duplicateSection'),
                    onAction: () => onEdit({ kind: 'duplicate_section', sectionId }),
                  },
                  {
                    content: t('themes.editor.removeSection'),
                    destructive: true,
                    onAction: () => onEdit({ kind: 'remove_section', sectionId }),
                  },
                ]}
              />

              {here && (section.blocks.length > 0 || offered.length > 0) ? (
                <div
                  style={{
                    marginInlineStart: SPACE['300'],
                    paddingInlineStart: SPACE['200'],
                    borderInlineStart: `1px solid ${color('border')}`,
                  }}
                >
                  {section.blocks.map((block, at) => {
                    const target = { sectionId, blockId: block.id };
                    return (
                      <Row
                        key={block.id}
                        name={offered.find((entry) => entry.type === block.type)?.name ?? block.type}
                        hidden={block.disabled === true}
                        selected={selection.blockId === block.id}
                        busy={busy}
                        first={at === 0}
                        last={at === section.blocks.length - 1}
                        onSelect={() => onSelect({ path, ...target })}
                        onMove={(by) => onEdit({ kind: 'move_block', ...target, toIndex: at + by })}
                        onToggle={() =>
                          onEdit({ kind: 'toggle_block', ...target, disabled: block.disabled !== true })
                        }
                        more={[
                          {
                            content: t('themes.editor.removeBlockLong'),
                            destructive: true,
                            onAction: () => onEdit({ kind: 'remove_block', ...target }),
                          },
                        ]}
                      />
                    );
                  })}
                  {offered.length > 0 ? (
                    <AddMenu
                      label={t('themes.editor.addBlockTo')}
                      disabled={busy || full}
                      items={offered.map((block) => ({
                        content: block.name ?? block.type,
                        onAction: () => onEdit({ kind: 'add_block', sectionId, blockType: block.type }),
                      }))}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}

        {document.addable.length > 0 ? (
          <AddMenu
            label={t('themes.editor.addSectionTo')}
            disabled={busy}
            items={document.addable.map((entry) => ({
              content: entry.name,
              onAction: () => onEdit({ kind: 'add_section', sectionType: entry.type }),
            }))}
          />
        ) : null}
      </BlockStack>
    </section>
  );
}

function AddMenu({
  label,
  disabled,
  items,
}: {
  readonly label: string;
  readonly disabled: boolean;
  readonly items: readonly MenuItem[];
}) {
  return (
    <InlineStack>
      <ActionMenu label={label} items={items} disabled={disabled} align="start" size="slim">
        <InlineStack gap="100" blockAlign="center" wrap={false}>
          <Glyph name="add" />
          {label}
        </InlineStack>
      </ActionMenu>
    </InlineStack>
  );
}

function Row({
  name,
  hidden,
  selected,
  busy,
  first,
  last,
  onSelect,
  onMove,
  onToggle,
  more,
}: {
  readonly name: string;
  readonly hidden: boolean;
  readonly selected: boolean;
  readonly busy: boolean;
  readonly first: boolean;
  readonly last: boolean;
  readonly onSelect: () => void;
  readonly onMove: (by: -1 | 1) => void;
  readonly onToggle: () => void;
  readonly more: readonly MenuItem[];
}) {
  const t = useTranslate();
  const tool = (label: string, glyph: GlyphName, onClick: () => void, disabled = false) => (
    <Button
      size="slim"
      variant="tertiary"
      disabled={busy || disabled}
      onClick={onClick}
      accessibilityLabel={label}
    >
      <Glyph name={glyph} />
    </Button>
  );

  return (
    <div
      style={{
        borderRadius: RADIUS['200'],
        background: selected ? color('surfaceSelected') : 'transparent',
      }}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        style={{
          display: 'block',
          width: '100%',
          padding: SPACE['200'],
          border: 0,
          borderRadius: RADIUS['200'],
          background: 'transparent',
          color: color(hidden ? 'textSecondary' : 'text'),
          font: 'inherit',
          textAlign: 'start',
          cursor: 'pointer',
        }}
      >
        <InlineStack gap="150" blockAlign="center" wrap={false}>
          <Text as="span" variant="bodyMd" truncate>
            {name}
          </Text>
          {hidden ? <Badge>{t('themes.editor.hidden')}</Badge> : null}
        </InlineStack>
      </button>
      {/* For the selected row only: a panel of forty buttons hides the names. */}
      {selected ? (
        <InlineStack gap="100" wrap={false}>
          {tool(t('themes.editor.moveSectionUp', { name }), 'up', () => onMove(-1), first)}
          {tool(t('themes.editor.moveSectionDown', { name }), 'down', () => onMove(1), last)}
          {tool(
            t(hidden ? 'themes.editor.show' : 'themes.editor.hide', { name }),
            hidden ? 'hidden' : 'shown',
            onToggle,
          )}
          <ActionMenu
            label={t('themes.library.moreFor', { name })}
            items={more}
            disabled={busy}
            align="start"
            size="slim"
          >
            <Glyph name="more" />
          </ActionMenu>
        </InlineStack>
      ) : null}
    </div>
  );
}
