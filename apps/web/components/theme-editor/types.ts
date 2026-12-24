/**
 * Web · components/theme-editor/types.ts
 * The shapes the theme editor and its server actions share.
 * Layer: web.
 */

import type { SettingDefinition } from './SettingInput';

export interface EditorBlock {
  readonly id: string;
  readonly type: string;
  /** What the merchant calls it here. */
  readonly name?: string;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly disabled?: boolean;
}

export interface EditorSection {
  readonly id: string;
  readonly type: string;
  /** What the merchant calls it here. */
  readonly name?: string;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly blocks: readonly EditorBlock[];
  readonly disabled: boolean;
}

export interface SectionSchemaSummary {
  readonly name: string;
  readonly settings?: readonly SettingDefinition[];
  readonly blocks?: readonly {
    readonly type: string;
    readonly name?: string;
    /** How many of these one section takes. */
    readonly limit?: number;
    readonly settings?: readonly SettingDefinition[];
  }[];
  readonly max_blocks?: number;
}

export interface AddableSection {
  readonly type: string;
  readonly name: string;
  readonly presets?: readonly string[];
}

export type Schemas = Readonly<Record<string, SectionSchemaSummary | undefined>>;

/** What a section or a block is called: by the merchant, by the theme, or by its type. */
export const partLabel = (part: { readonly name?: string; readonly type: string }, schemaName?: string): string =>
  part.name && !part.name.startsWith('t:') ? part.name : (schemaName ?? part.type);

/** One file of the theme that is open: the template, a group, or the settings. */
export interface OpenDocument {
  readonly path: string;
  readonly name: string;
  readonly kind: 'template' | 'group' | 'settings';
  readonly sections: readonly EditorSection[];
  readonly version: number;
  readonly schemas: Schemas;
  readonly addable: readonly AddableSection[];
}

/** What the pages of a template are about. */
export interface ThemeAbout {
  /** `article`, `page`, `blog`, `entry`, or null for a page about no record. */
  readonly record: string | null;
  /** The key of the content type its entries are of, when that is known. */
  readonly contentType: string | null;
}

/** What is selected, and in which file. */
export interface Selection {
  readonly path: string;
  readonly sectionId: string;
  readonly blockId: string | null;
}
