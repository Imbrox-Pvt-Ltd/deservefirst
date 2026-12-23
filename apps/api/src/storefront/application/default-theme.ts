/**
 * Storefront · application/default-theme.ts
 * The theme a new store opens with.
 *
 * A store without a published theme answers every address with "not set up
 * yet". Given one as it is created, it is a working website from its first
 * minute. Safe to run again: a store that has any theme is left alone, because
 * by then the choice is the merchant's.
 * Layer: application.
 */

import type { ThemeRecord, RoleChange, ThemeSource } from '../domain';
import { versionRefFor } from '../domain';
import type { ThemeVersionStore } from './publish-service';
import { readWholeTheme } from './theme-library';

export interface DefaultThemeRepository {
  all(): Promise<readonly ThemeRecord[]>;
  create(input: { readonly id: string; readonly name: string; readonly versionRef: string }): Promise<void>;
  applyRoleChange(change: RoleChange): Promise<void>;
}

export class DefaultThemeService {
  constructor(
    private readonly theme: {
      readonly name: string;
      readonly source: ThemeSource & { manifest(): Promise<ReadonlySet<string>> };
    },
    private readonly versions: ThemeVersionStore,
    private readonly newId: () => string,
  ) {}

  /** The caller supplies a repository already scoped to the store. */
  async provide(themes: DefaultThemeRepository): Promise<{ themeId: string } | null> {
    const existing = await themes.all();
    /**
     * Interrupted between the two writes below, a store holds one theme and
     * none is live. Running again finishes that instead of adding a second.
     */
    if (existing.length > 0) {
      const [only] = existing;
      const unfinished =
        existing.length === 1 && only?.role !== 'main' && only?.name === this.theme.name;
      if (!unfinished) return null;
      await themes.applyRoleChange({
        promote: { themeId: only.id, versionRef: only.versionRef },
        demote: null,
      });
      return { themeId: only.id };
    }

    const files = await readWholeTheme(this.theme.source);
    if (files.length === 0) throw new Error('The default theme has no files.');
    const versionRef = versionRefFor(files);
    const id = this.newId();

    await this.versions.write(id, versionRef, files);
    await themes.create({ id, name: this.theme.name, versionRef });
    await themes.applyRoleChange({ promote: { themeId: id, versionRef }, demote: null });
    return { themeId: id };
  }
}
