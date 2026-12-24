'use client';

/**
 * Web · components/custom-fields/DeleteField.tsx
 * Deletes a field, and what it holds only when somebody chooses that too.
 *
 * Its values are destroyed by a second question that names how many records
 * hold one, which is only certain once the field is gone. Whoever stops there
 * has deleted the field and kept the values.
 * Layer: web.
 */

import { useRef, useState } from 'react';

import type { FieldOwner } from '@deservefirst/contracts';
import { BlockStack, Text, useTranslate } from '@deservefirst/ui';

import { deleteFieldDefinition, eraseHiddenValues } from '../../app/actions/custom-fields';
import { readHiddenFields } from '../../app/actions/hidden-fields';
import type { ContentResult } from '../../lib/content-admin';
import { ConfirmDelete } from '../content/ConfirmDelete';
import { useHolds, type HiddenFieldDto } from './HiddenFields';

export function DeleteField({ owner, id, name, open, mayErase, onClose, onDone }: {
  readonly owner: FieldOwner;
  readonly id: string;
  readonly name: string;
  readonly open: boolean;
  /** Whether its values are this person's to destroy: published content may hold them. */
  readonly mayErase: boolean;
  onClose(): void;
  /** The field is gone, whatever became of its values. */
  onDone(): void;
}) {
  const t = useTranslate();
  const holds = useHolds();
  const [values, setValues] = useState(false);
  const [left, setLeft] = useState<HiddenFieldDto | null>(null);
  /** Deleted, but the question about its values could not be asked yet. */
  const gone = useRef(false);

  const run = async (): Promise<ContentResult<unknown>> => {
    if (!gone.current) {
      const result = await deleteFieldDefinition(id);
      if (!result.ok) return result;
      gone.current = true;
    }
    if (!values) return { ok: true };
    const hidden = await readHiddenFields(owner);
    if (!hidden.ok || !hidden.data) return hidden;
    const field = hidden.data.find((one) => one.id === id);
    if (!field) return { ok: true };
    if (field.records === 0) return eraseHiddenValues({ owner }, id, 0);
    setLeft(field);
    return { ok: true };
  };

  return (
    <>
      <ConfirmDelete
        open={open && left === null}
        title={t('customField.delete.title', { name })}
        body={t('customField.delete.body')}
        run={run}
        onClose={() => (gone.current ? onDone() : onClose())}
        onDone={() => setLeft((current) => {
          if (current === null) onDone();
          return current;
        })}
      >
        <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <legend className="df-visually-hidden">{t('customField.delete.choice')}</legend>
          <BlockStack gap="100">
            {[false, true].map((also) => (
              <label key={String(also)} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 28 }}>
                <input
                  type="radio"
                  name="delete-field"
                  value={also ? 'values' : 'field'}
                  checked={values === also}
                  disabled={gone.current || (also && !mayErase)}
                  onChange={() => setValues(also)}
                />
                <Text as="span">{t(also ? 'customField.delete.withValues' : 'customField.delete.only')}</Text>
              </label>
            ))}
          </BlockStack>
          {mayErase ? null : <Text as="p" tone="subdued" variant="bodySm">{t('hiddenField.held')}</Text>}
        </fieldset>
      </ConfirmDelete>
      <ConfirmDelete
        open={left !== null}
        title={t('hiddenField.erase.title', { name })}
        body={left ? `${holds(left)} ${t('hiddenField.erase.body')}` : ''}
        run={() => eraseHiddenValues({ owner }, id, left!.records)}
        onClose={onDone}
        onDone={onDone}
      />
    </>
  );
}
