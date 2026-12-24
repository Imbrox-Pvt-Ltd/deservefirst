/**
 * Web · components/custom-fields/use-kept-form.ts
 * An editor's form as the text kept on this device wants it: one name for each
 * thing somebody can write.
 *
 * The store's own fields are one object inside the form. Kept like that, one of
 * them changed elsewhere would hold back all of them, and none could be copied.
 * Layer: web.
 */

import { useMemo } from 'react';

import { fieldName, fieldsApart, fieldsBack, type FieldValues } from '../../lib/custom-field-form';
import type { useFieldData } from './FieldsCard';

const OWN = 'fields.';

export function useKeptForm<F extends { readonly fields: FieldValues }>(
  own: ReturnType<typeof useFieldData>,
  base: F,
  form: F,
  rich: readonly string[],
) {
  const definitions = own.data?.definitions;
  const names = useMemo(() => (definitions ?? []).map(fieldName), [definitions]);
  const apart = ({ fields, ...rest }: F) => ({ ...rest, ...fieldsApart(names, fields, OWN) }) as Record<string, unknown>;
  return {
    base: useMemo(() => apart(base), [base, names]),
    // The same object until something is typed: that is how a save is told from more typing.
    form: useMemo(() => apart(form), [form, names]),
    rich: useMemo(
      () => [...rich, ...(definitions ?? []).filter(({ type }) => type === 'rich_text').map((field) => OWN + fieldName(field))],
      [rich, definitions],
    ),
    /** The form with what was put back in it, and nothing else touched. */
    withRestored: (current: F, restored: Readonly<Record<string, unknown>>): F => {
      const plain = Object.fromEntries(Object.entries(restored).filter(([name]) => !name.startsWith(OWN)));
      return { ...current, ...plain, fields: fieldsBack(current.fields, restored, OWN) };
    },
    /** Says of each reference put back that its name is still to come. */
    nameLater: (restored: Readonly<Record<string, unknown>>) => own.putBack(fieldsBack({}, restored, OWN)),
  };
}
