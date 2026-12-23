/**
 * Storefront · application/theme-library.ts
 * Keeping a store's themes: rename, duplicate, download, delete.
 *
 * None of these touches what customers see. Going live is `PublishService`'s
 * and nothing here can do it.
 * Layer: application.
 */

import { writeZip } from '../../core/archive';
import type { ThemeFile, ThemeRecord, ThemeSource } from '../domain';
import type { ThemeVersionStore } from './publish-service';
import { versionRefInTurns } from './version-ref';

export interface ThemeLibraryRepository {
  byId(themeId: string): Promise<ThemeRecord | null>;
  create(input: { readonly id: string; readonly name: string; readonly versionRef: string }): Promise<void>;
  rename(themeId: string, name: string): Promise<boolean>;
  /** False when the theme is live or gone. */
  remove(themeId: string): Promise<boolean>;
}

export class ThemeLibraryError extends Error {
  constructor(
    readonly code: 'not_found' | 'name_required' | 'name_too_long' | 'theme_is_live',
    message: string,
  ) {
    super(message);
    this.name = 'ThemeLibraryError';
  }
}

export const THEME_NAME_LIMIT = 50;

type CompleteSource = ThemeSource & { manifest(): Promise<ReadonlySet<string>> };

/** Every file of a theme, as bytes, so an image survives the trip. */
export async function readWholeTheme(source: CompleteSource): Promise<readonly ThemeFile[]> {
  const files: ThemeFile[] = [];
  for (const path of [...(await source.manifest())].sort()) {
    const contents = source.readBytes ? await source.readBytes(path) : await source.read(path);
    if (contents !== null) files.push({ path, contents });
  }
  return files;
}

export class ThemeLibraryService {
  constructor(
    private readonly themes: ThemeLibraryRepository,
    private readonly versions: ThemeVersionStore,
    private readonly sourceOf: (theme: ThemeRecord) => CompleteSource,
    private readonly newId: () => string,
  ) {}

  async rename(themeId: string, name: string): Promise<{ themeId: string; name: string }> {
    const accepted = nameFrom(name);
    if (!(await this.themes.rename(themeId, accepted))) throw missing();
    return { themeId, name: accepted };
  }

  /** `name` is the caller's, because "Copy of" is in the merchant's language. */
  async duplicate(themeId: string, name: string): Promise<{ themeId: string; name: string }> {
    const theme = await this.find(themeId);
    const accepted = nameFrom(name.slice(0, THEME_NAME_LIMIT));
    const files = await readWholeTheme(this.sourceOf(theme));

    // A copy is a stored version from the start, even of a theme that is still
    // served from a folder: editing one must never change the other.
    const versionRef = await versionRefInTurns(files);
    const id = this.newId();
    await this.versions.write(id, versionRef, files);
    await this.themes.create({ id, name: accepted, versionRef });
    return { themeId: id, name: accepted };
  }

  async download(themeId: string): Promise<{ filename: string; archive: Buffer }> {
    const theme = await this.find(themeId);
    const stem = theme.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'theme';
    return {
      filename: `${stem}.zip`,
      archive: await writeZip(await readWholeTheme(this.sourceOf(theme))),
    };
  }

  async remove(themeId: string): Promise<{ deleted: true }> {
    await this.find(themeId);
    if (!(await this.themes.remove(themeId))) {
      throw new ThemeLibraryError(
        'theme_is_live',
        'The live theme cannot be deleted. Publish another theme first.',
      );
    }
    return { deleted: true };
  }

  private async find(themeId: string): Promise<ThemeRecord> {
    const theme = await this.themes.byId(themeId);
    if (!theme) throw missing();
    return theme;
  }
}

function missing(): ThemeLibraryError {
  return new ThemeLibraryError('not_found', 'That theme no longer exists.');
}

function nameFrom(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name === '') throw new ThemeLibraryError('name_required', 'Give the theme a name.');
  if (name.length > THEME_NAME_LIMIT) {
    throw new ThemeLibraryError(
      'name_too_long',
      `A theme name can have at most ${THEME_NAME_LIMIT} characters.`,
    );
  }
  return name;
}
