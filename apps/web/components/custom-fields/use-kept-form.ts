/**
 * Web · components/custom-fields/use-kept-form.ts
 * An editor's form as the text kept on this device wants it: one name for each
 * thing somebody can write.
 *
 * The store's own fields are one object inside the form. Kept like that, one of
 * them changed elsewhere would hold back all of them, and none could be copied.
 * The search listing is one object as well, and is taken apart the same way.
 * Layer: web.
 */

import { useMemo } from 'react';

import { useTranslate } from '@deservefirst/ui';

import type { ListingForm } from '../../lib/content-admin';
import { fieldName, fieldsApart, fieldsBack, type FieldValues } from '../../lib/custom-field-form';
import { LISTING, tellField, type TellKept } from '../../lib/kept-words';
import { useStoreTime } from '../StoreTime';
import type { useFieldData } from './FieldsCard';

const OWN = 'fields.';

const under = (prefix: string, parts: Readonly<Record<string, unknown>>) =>
  Object.fromEntries(Object.entries(parts).filter(([name]) => name.startsWith(prefix)).map(([name, value]) => [name.slice(prefix.length), value]));

export function useKeptForm<F extends { readonly fields: FieldValues; readonly listing: ListingForm }>(
  own: ReturnType<typeof useFieldData>,
  base: F,
  form: F,
  rich: readonly string[],
  /** The form's own parts; the store's fields are told here. */
  tellPart: TellKept,
) {
  const t = useTranslate();
  const moment = useStoreTime();
  const definitions = own.data?.definitions;
  const names = useMemo(() => (definitions ?? []).map(fieldName), [definitions]);
  const apart = ({ fields, listing, ...rest }: F) => ({
    ...rest,
    ...Object.fromEntries(Object.entries(listing).map(([name, value]) => [LISTING + name, value])),
    ...fieldsApart(names, fields, OWN),
  }) as Record<string, unknown>;
  return {
    base: useMemo(() => apart(base), [base, names]),
    // The same object until something is typed: that is how a save is told from more typing.
    form: useMemo(() => apart(form), [form, names]),
    rich: useMemo(
      () => [...rich, ...(definitions ?? []).filter(({ type }) => type === 'rich_text').map((field) => OWN + fieldName(field))],
      [rich, definitions],
    ),
    tell: ((name, value) => {
      if (!name.startsWith(OWN)) return tellPart(name, value);
      const key = name.slice(OWN.length);
      return tellField(
        t, definitions?.find((field) => fieldName(field) === key), key, value,
        own.data ?? { entries: [], files: [] }, (iso) => moment(iso, { withTime: true }),
      );
    }) satisfies TellKept,
    /** The form with what was put back in it, and nothing else touched. */
    withRestored: (current: F, restored: Readonly<Record<string, unknown>>): F => {
      const plain = Object.fromEntries(Object.entries(restored).filter(([name]) => !name.startsWith(OWN) && !name.startsWith(LISTING)));
      return { ...current, ...plain, listing: { ...current.listing, ...under(LISTING, restored) }, fields: fieldsBack(current.fields, restored, OWN) };
    },
    /** Says of each reference put back that its name is still to come. */
    nameLater: (restored: Readonly<Record<string, unknown>>) => own.putBack(fieldsBack({}, restored, OWN)),
  };
}
