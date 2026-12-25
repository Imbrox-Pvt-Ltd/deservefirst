/**
 * Content · application/shop-fields.ts
 * What the shop itself holds in the store's own fields.
 *
 * A shop is one record that is not content's: it has no version here and no
 * other form saves with it. So what was changed is all that is sent, and two
 * people who fill in different fields at once keep both.
 * Layer: application.
 */

import type { FieldReader, FieldValues, RecordFields } from './custom-field-values';
import { fieldsMove } from './custom-field-values';

export interface ShopFieldPorts {
  /** Runs the work in one transaction. */
  readonly together: <T>(work: () => Promise<T>) => Promise<T>;
  /** Marks the store as changed, and writes in its history which fields were. */
  readonly saved: (storeId: string, names: readonly string[]) => Promise<void>;
}

export class ShopFields {
  constructor(
    private readonly fields: RecordFields,
    private readonly ports: ShopFieldPorts,
  ) {}

  /** `storeId` is the store the request stands in, never one it names. */
  async save(storeId: string, sent: FieldValues | undefined, reader: FieldReader): Promise<FieldValues> {
    const prepared = await this.fields.prepare(storeId, sent, reader);
    if (fieldsMove(prepared)) {
      const cleared = new Set(prepared.clear);
      const names = [
        ...prepared.put.map(({ namespace, key }) => `${namespace}.${key}`),
        ...(cleared.size > 0 ? await this.fields.namesOf(cleared) : []),
      ];
      await this.ports.together(async () => {
        await this.fields.write(storeId, prepared);
        await this.ports.saved(storeId, names);
      });
    }
    return this.fields.read(storeId);
  }
}
