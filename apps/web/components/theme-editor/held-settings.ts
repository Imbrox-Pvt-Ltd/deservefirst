/**
 * Web · components/theme-editor/held-settings.ts
 * What somebody typed that the server does not have, and why.
 *
 * A refused setting used to go back to its old value, and a long text was gone.
 * Now it stays in its field until it is changed or accepted, so whatever the
 * server answers is laid under it and never over it.
 * Layer: web (pure).
 */

import { tooLongIn, tooLongReason } from '@deservefirst/contracts';

import type { ThemeResult } from '../../app/actions/theme-library';
import type { EditorSection } from './types';

export interface Place {
  readonly path: string;
  readonly sectionId: string;
  readonly blockId: string | null;
}

export type Refusal = Pick<ThemeResult, 'code' | 'error' | 'problems'> & {
  /** Its sentence, when it was refused here and not by the server. */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, number>>;
};

export interface HeldSetting extends Place {
  readonly settingId: string;
  readonly value: unknown;
  readonly refusal: Refusal;
}

export type Held = readonly HeldSetting[];

/** The same check the API makes, so it is known while typing and nothing is sent. */
export function refusedHere(settingId: string, value: unknown): Refusal | null {
  const found = tooLongIn({ settings: { [settingId]: value } });
  if (found === null) return null;
  return found === 'too-deep' ? { reason: 'error.requestTooLarge' } : tooLongReason(found);
}

export const samePlace = (a: Place, b: Place): boolean =>
  a.path === b.path && a.sectionId === b.sectionId && a.blockId === b.blockId;

export const without = (held: Held, place: Place, settingId: string): Held =>
  held.filter((entry) => entry.settingId !== settingId || !samePlace(entry, place));

/** Only what still has a field: taking a section away was asked for. */
export const stillThere = (held: Held, path: string, sections: readonly EditorSection[]): Held =>
  held.filter(({ path: at, sectionId, blockId }) => {
    if (at !== path) return true;
    const section = sections.find((entry) => entry.id === sectionId);
    return section !== undefined && (blockId === null || section.blocks.some((block) => block.id === blockId));
  });

export function withSettings(
  sections: readonly EditorSection[],
  { sectionId, blockId }: Pick<Place, 'sectionId' | 'blockId'>,
  settings: Readonly<Record<string, unknown>>,
): readonly EditorSection[] {
  const changed = <T extends { settings: Readonly<Record<string, unknown>> }>(entry: T): T => ({
    ...entry,
    settings: { ...entry.settings, ...settings },
  });
  return sections.map((section) => {
    if (section.id !== sectionId) return section;
    if (blockId === null) return changed(section);
    return {
      ...section,
      blocks: section.blocks.map((block) => (block.id === blockId ? changed(block) : block)),
    };
  });
}

/** What the server holds, with what was typed laid over it. */
export const withHeld = (sections: readonly EditorSection[], held: Held, path: string): readonly EditorSection[] =>
  held
    .filter((entry) => entry.path === path)
    .reduce((shown, entry) => withSettings(shown, entry, { [entry.settingId]: entry.value }), sections);
