'use client';

/**
 * Web · components/content-types/EntryFieldRow.tsx
 * One field of an entry: its name, and what it holds as a line to press.
 *
 * Pressing the line opens the field's own input in its place. It then stays
 * open until the entry is saved or discarded, because a form that closes behind
 * somebody moves what they are about to press. A refused field is always open.
 * Layer: web.
 */

import { useEffect, useRef, useState } from 'react';

import { pointsAt } from '@deservefirst/contracts';
import { Icon, Text, useTranslate } from '@deservefirst/ui';

import { FieldInput, type FieldInputProps } from '../custom-fields/FieldInput';

/** Where somebody types first, before any button around it. */
const FIRST = ['[contenteditable="true"]', 'input:not([type="color"]), textarea, select', 'button'];

export function EntryFieldRow({ name, required, said, startsOpen, round, ...input }: Omit<FieldInputProps, 'labelHidden'> & {
  readonly name: string;
  readonly required: boolean;
  /** What it holds, in words. Empty when it holds nothing. */
  readonly said: string;
  /** A new entry is written from top to bottom, so nothing has to be opened first. */
  readonly startsOpen: boolean;
  /** Changes when the entry is saved, discarded or restored. */
  readonly round: number;
}) {
  const t = useTranslate();
  const [asked, setAsked] = useState(startsOpen);
  const place = useRef<HTMLDivElement>(null);
  /** Only a press moves the focus; a refusal and a reset do not. */
  const pressed = useRef(false);
  const { field, value, disabled, onChange } = input;
  const open = asked || Boolean(input.error);

  useEffect(() => setAsked(startsOpen), [round, startsOpen]);
  useEffect(() => {
    if (!open || !pressed.current) return;
    pressed.current = false;
    for (const wanted of FIRST) {
      const found = place.current?.querySelector<HTMLElement>(wanted);
      if (found) return found.focus();
    }
  }, [open]);

  const icon = pointsAt(field.type) === 'file' ? 'image' : pointsAt(field.type) === null ? 'text' : 'metafields';
  const colour = field.type === 'color' && typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null;

  return (
    <div className="df-record__row">
      <div className="df-record__name" aria-hidden="true" title={field.description ?? undefined}>
        <Text as="span">{name}</Text>
        {required ? <Text as="span">*</Text> : null}
      </div>
      <div className="df-record__value">
        {open ? null : field.type === 'boolean' ? (
          <span className="df-pill df-pill--two" role="group" aria-label={field.name}>
            {([['customField.no', false], ['customField.yes', true]] as const).map(([word, answer]) => (
              <button
                key={word}
                type="button"
                aria-pressed={value === answer}
                aria-disabled={disabled || undefined}
                // Pressed again, it is not answered any more.
                onClick={() => (disabled ? undefined : onChange(value === answer ? null : answer))}
              >
                {t(word)}
              </button>
            ))}
          </span>
        ) : disabled && !said ? (
          // Nothing to open, and nothing this person could add.
          <span className="df-record__none"><Text as="span" tone="subdued">{t('customField.unset')}</Text></span>
        ) : (
          <button
            type="button"
            className={said ? 'df-pill' : 'df-pill df-pill--empty'}
            aria-label={t('kit.about', { name: field.name, value: said || t('entryEditor.field.add') })}
            onClick={() => {
              pressed.current = true;
              setAsked(true);
            }}
          >
            {colour ? <i className="df-pill__colour" style={{ background: colour }} /> : <Icon name={said ? icon : 'plus'} size={16} outline />}
            <span>{said || t('entryEditor.field.add')}</span>
          </button>
        )}
        {/* There from the start, so what is typed in it is never taken off the page. */}
        <div ref={place} hidden={!open}>
          <FieldInput {...input} labelHidden />
        </div>
      </div>
    </div>
  );
}
