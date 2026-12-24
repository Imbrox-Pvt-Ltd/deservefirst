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
import { useTranslate } from '@deservefirst/ui';

import { deleteFieldDefinition, eraseHiddenValues } from '../../app/actions/custom-fields';
import { readHiddenFields } from '../../app/actions/hidden-fields';
import type { ContentResult } from '../../lib/content-admin';
import { Choices } from '../Choices';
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
        <Choices
          legend={t('customField.delete.choice')}
          name="delete-field"
          value={values ? 'values' : 'field'}
          disabled={gone.current}
          options={[
            { value: 'field', label: t('customField.delete.only') },
            {
              value: 'values', label: t('customField.delete.withValues'),
              disabled: !mayErase, help: mayErase ? undefined : t('hiddenField.held'),
            },
          ]}
          onChange={(answer) => setValues(answer === 'values')}
        />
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
