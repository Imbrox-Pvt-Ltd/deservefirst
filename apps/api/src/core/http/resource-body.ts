/**
 * Core · http/resource-body.ts
 * Turns a request body into a typed field patch from a ResourceDefinition.
 *
 * Controllers stop hand-rolling `...(body.x === undefined ? {} : { x: … })` and
 * enum casts: writable fields, types, and enum values live on the resource
 * (§13.2). The result is still passed to the module service — this is not a
 * generic writer that bypasses domain invariants (§13.1 / generic-list.ts).
 * Layer: core/http.
 */

import type { FieldDefinition, ResourceDefinition } from '@deservefirst/contracts';

export type ResourceBodyMode = 'create' | 'patch';

export class ResourceBodyError extends Error {
  readonly status = 422;
  readonly field: string;
  constructor(field: string, detail: string) {
    super(`${field}: ${detail}`);
    this.name = 'ResourceBodyError';
    this.field = field;
  }
}

export interface ParseResourceBodyOptions {
  readonly mode: ResourceBodyMode;
  /** Required when the resource has writable `money` fields. */
  readonly parseMoney?: (value: unknown, field: string) => unknown;
}

/**
 * Fields the resource declares as mass-assignable from an HTTP body.
 */
export function writableFields(resource: ResourceDefinition): readonly FieldDefinition[] {
  return resource.fields.filter((field) => field.writable === true);
}

/**
 * Build a create/patch object from `body` using only `writable` resource fields.
 *
 * - **patch**: omit keys that are missing or `undefined` (partial update).
 * - **create**: same omit for optional fields; `required` string/handle fields
 *   default to `''` when absent (domain validates emptiness); required money
 *   and enum fields must be present.
 */
export function parseResourceBody(
  resource: ResourceDefinition,
  body: Readonly<Record<string, unknown>>,
  options: ParseResourceBodyOptions,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  for (const field of writableFields(resource)) {
    const raw = body[field.name];
    const missing = raw === undefined;

    if (missing) {
      if (options.mode === 'patch') continue;
      if (!field.required) continue;
      if (field.type === 'string' || field.type === 'text' || field.type === 'richtext' || field.type === 'handle') {
        out[field.name] = '';
        continue;
      }
      throw new ResourceBodyError(field.name, 'is required');
    }

    out[field.name] = coerceField(field, raw, options);
  }

  return out;
}

function coerceField(
  field: FieldDefinition,
  raw: unknown,
  options: ParseResourceBodyOptions,
): unknown {
  if (raw === null) {
    if (field.required) {
      throw new ResourceBodyError(field.name, 'must not be null');
    }
    return null;
  }

  switch (field.type) {
    case 'string':
    case 'text':
    case 'richtext':
    case 'handle':
    // As text: a number this wide loses its last digits on the way through one.
    case 'wide_decimal':
      return String(raw);

    case 'integer':
      return Number(raw);

    case 'decimal':
      return Number(raw);

    case 'boolean':
      return Boolean(raw);

    case 'enum': {
      const value = String(raw);
      const allowed = field.values ?? [];
      if (!allowed.includes(value)) {
        throw new ResourceBodyError(
          field.name,
          `must be one of ${allowed.map((v) => `"${v}"`).join(', ')}`,
        );
      }
      return value;
    }

    case 'money': {
      if (!options.parseMoney) {
        throw new ResourceBodyError(field.name, 'money parser is not configured');
      }
      return options.parseMoney(raw, field.name);
    }

    case 'json':
      return raw;

    case 'date':
    case 'datetime':
      return String(raw);

    case 'reference':
    case 'id':
    case 'file':
      return String(raw);

    default: {
      const _exhaustive: never = field.type;
      throw new ResourceBodyError(field.name, `unsupported field type "${_exhaustive as string}"`);
    }
  }
}
