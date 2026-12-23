/**
 * Web · components/theme-editor/types.ts
 * The shapes the theme editor and its server actions share.
 * Layer: web.
 */

import type { SettingDefinition } from './SettingInput';

export interface EditorBlock {
  readonly id: string;
  readonly type: string;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly disabled?: boolean;
}

export interface EditorSection {
  readonly id: string;
  readonly type: string;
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

/** What is selected, and in which file. */
export interface Selection {
  readonly path: string;
  readonly sectionId: string;
  readonly blockId: string | null;
}
