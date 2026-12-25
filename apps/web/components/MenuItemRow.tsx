'use client';

/**
 * Web · components/MenuItemRow.tsx
 * One item of a menu: its handle, what it says, where it leads, what can be done.
 *
 * The handle is one control for both ways of moving: drag it, or focus it and
 * use the arrow keys. Pointer events rather than the browser's own drag and
 * drop, which does not exist on a touch screen.
 * Layer: web.
 */

import { Badge, Button, Text, useTranslate } from '@deservefirst/ui';

import { MENU_MAX_DEPTH, type MenuStep } from '../lib/menu-tree';
import type { MenuItemDto, MenuLinkDto } from '../lib/types';

/** How far one level is indented, and how far sideways a drag must go. */
export const MENU_LEVEL_WIDTH = 28;

const STEPS: Readonly<Record<string, MenuStep>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowRight: 'in',
  ArrowLeft: 'out',
};

/** A line at one edge of the row, shifted to the level the drop would take. */
export interface MenuDropMark {
  readonly side: 'above' | 'below';
  readonly indent: number;
}

export interface MenuItemRowProps {
  readonly item: MenuItemDto;
  readonly name: string;
  readonly depth: number;
  readonly lifted: boolean;
  readonly drop: MenuDropMark | null;
  readonly link: MenuLinkDto | undefined;
  readonly canManage: boolean;
  /** The id of the text that says how the handle is used. */
  readonly help?: string;
  readonly onStep: (direction: MenuStep) => void;
  readonly onLift: (x: number) => void;
  readonly onDrag: (x: number, y: number) => void;
  readonly onDrop: () => void;
  readonly onCancel: () => void;
  readonly onEdit: () => void;
  readonly onAdd: () => void;
  readonly onRemove: () => void;
}

export function MenuItemRow({
  item,
  name,
  depth,
  lifted,
  drop,
  link,
  canManage,
  help,
  onStep,
  onLift,
  onDrag,
  onDrop,
  onCancel,
  onEdit,
  onAdd,
  onRemove,
}: MenuItemRowProps) {
  const t = useTranslate();
  const state = link?.state ?? 'ok';
  const kind = t(`menu.target.${item.target}`);
  const leadsTo =
    item.target === 'http' ? item.url : link?.subjectTitle ? t('menu.item.leadsTo', { kind, title: link.subjectTitle }) : kind;

  return (
    <li
      data-menu-row
      className={lifted ? 'df-menutree__row df-menutree__row--lifted' : 'df-menutree__row'}
      style={{ marginInlineStart: (depth - 1) * MENU_LEVEL_WIDTH }}
    >
      {drop ? (
        <span
          aria-hidden
          className={`df-menutree__drop df-menutree__drop--${drop.side}`}
          style={{ insetInlineStart: drop.indent }}
        />
      ) : null}
      {canManage ? (
        <button
          type="button"
          className="df-menutree__handle"
          aria-label={t('menu.move.handle', { title: name })}
          aria-describedby={help}
          onClick={(event) => event.currentTarget.focus()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onCancel();
            const direction = STEPS[event.key];
            if (!direction) return;
            event.preventDefault();
            onStep(direction);
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            onLift(event.clientX);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              onDrag(event.clientX, event.clientY);
            }
          }}
          onPointerUp={onDrop}
          onPointerCancel={onCancel}
        >
          <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden>
            {[3, 8, 13].flatMap((y) =>
              [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />),
            )}
          </svg>
        </button>
      ) : null}
      <div className="df-menutree__text">
        <Text as="span">{name}</Text>
        <span className="df-menutree__leads">
          <Text as="span" tone="subdued" variant="bodySm">
            {leadsTo}
          </Text>
        </span>
        {state === 'ok' ? null : (
          <Badge tone={state === 'deleted' ? 'critical' : 'warning'}>
            {t(`menu.link.${state}`)}
          </Badge>
        )}
      </div>
      {canManage ? (
        <div className="df-menutree__actions">
          {depth < MENU_MAX_DEPTH ? (
            <Button variant="tertiary" size="slim" accessibilityLabel={t('menu.item.addSub.named', { title: name })} onClick={onAdd}>
              {t('menu.item.addSub')}
            </Button>
          ) : null}
          <Button variant="tertiary" size="slim" accessibilityLabel={t('menu.item.edit.named', { title: name })} onClick={onEdit}>
            {t('menu.item.edit')}
          </Button>
          <Button
            variant="tertiary"
            size="slim"
            icon="delete"
            accessibilityLabel={t('menu.item.remove.named', { title: name })}
            onClick={onRemove}
          />
        </div>
      ) : null}
    </li>
  );
}
