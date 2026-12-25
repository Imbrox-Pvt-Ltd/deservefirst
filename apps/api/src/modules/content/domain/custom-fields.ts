/**
 * Content · domain/custom-fields.ts
 * The rules of a store's own fields on posts, pages and blogs, and on itself.
 *
 * What a field is called, what it holds and which record it is on are fixed
 * once it exists: themes read it by that name, and values are stored in that
 * shape. Its label, its description and who may see it can change at any time.
 * Layer: domain (pure).
 */

import {
  CUSTOM_FIELD_LIMITS,
  CUSTOM_FIELD_TYPES,
  FIELD_IDENTIFIER,
  holdsEntries,
  isListKind,
  itemKind,
  type CustomFieldDefinition,
  type CustomFieldType,
  type FieldOwner,
} from '@deservefirst/contracts';

import { ContentInvariantError } from './content';

/** The record kinds, as the metafield table and the theme reader name them. */
const OWNER_ENTITIES: Readonly<Record<FieldOwner, string>> = {
  article: 'Article',
  page: 'Page',
  blog: 'Blog',
  shop: 'Store',
};

export const ownerEntityOf = (owner: FieldOwner): string => OWNER_ENTITIES[owner];

export const ownerOf = (entity: string): FieldOwner | null =>
  (Object.keys(OWNER_ENTITIES) as FieldOwner[]).find((owner) => OWNER_ENTITIES[owner] === entity) ??
  null;

/** What is stored beside every value, and what a theme reads as its `type`. */
const VALUE_TYPES: Readonly<Record<string, string>> = {
  single_line_text: 'single_line_text_field',
  multi_line_text: 'multi_line_text_field',
  rich_text: 'rich_text_field',
  integer: 'number_integer',
  decimal: 'number_decimal',
};

/** Every other kind has the same name in both places; a list is named after its items. */
export const valueTypeOf = (type: CustomFieldType): string => {
  const kind = itemKind(type);
  return `${isListKind(type) ? 'list.' : ''}${VALUE_TYPES[kind] ?? kind}`;
};

export const fieldTypeOf = (valueType: string): CustomFieldType | null =>
  CUSTOM_FIELD_TYPES.find((type) => valueTypeOf(type) === valueType) ?? null;

/** Refuses a definition the platform should not store. The first problem found. */
export function assertFieldDefinitionValid(
  field: Pick<CustomFieldDefinition, 'namespace' | 'key' | 'name' | 'description' | 'type' | 'contentTypeId'>,
): void {
  const max = CUSTOM_FIELD_LIMITS;
  if (field.name.trim() === '') {
    throw new ContentInvariantError('name', 'is required', 'content.error.nameRequired');
  }
  if (field.name.length > max.name) {
    throw new ContentInvariantError('name', `must be ${max.name} characters or fewer`, 'customField.error.tooLong', { max: max.name });
  }
  if ((field.description ?? '').length > max.description) {
    throw new ContentInvariantError('description', `must be ${max.description} characters or fewer`, 'customField.error.tooLong', { max: max.description });
  }
  for (const part of ['namespace', 'key'] as const) {
    if (!FIELD_IDENTIFIER.test(field[part])) {
      throw new ContentInvariantError(part, 'must be lower_snake_case', 'customField.error.identifier');
    }
    if (field[part].length > max.identifier) {
      throw new ContentInvariantError(part, `must be ${max.identifier} characters or fewer`, 'customField.error.tooLong', { max: max.identifier });
    }
  }
  if (!CUSTOM_FIELD_TYPES.includes(field.type)) {
    throw new ContentInvariantError('type', 'is not a kind of field this platform has', 'customField.error.type');
  }
  if (holdsEntries(field.type) !== (field.contentTypeId !== null)) {
    throw new ContentInvariantError(
      'contentTypeId',
      holdsEntries(field.type) ? 'choose the content type its entries come from' : 'only an entry field names a content type',
      holdsEntries(field.type) ? 'customField.error.contentType' : 'customField.error.contentTypeUnused',
    );
  }
}
