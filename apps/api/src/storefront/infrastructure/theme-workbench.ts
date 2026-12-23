/**
 * Storefront · infrastructure/theme-workbench.ts
 * The theme services that need a database, assembled for one store at a time.
 *
 * Previewing, keeping and providing themes all start with "this store's themes"
 * and "that theme's files". Assembled here so the composition root says what it
 * wants and not how it is built.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import {
  DefaultThemeService,
  PublishService,
  ThemeLibraryService,
  withDrafts,
  type DraftStore,
  type EditorService,
  type ThemeChecks,
  type ThemePreview,
} from '../application';
import {
  openPreview,
  signPreview,
  entrySuffixesFor,
  suffixesFor,
  type AlternateTemplateType,
  type ThemeRecord,
  type ThemeSource,
} from '../domain';
import { SqlThemeRepository, type FilesystemThemeVersionStore } from './theme-versions';

type CompleteSource = ThemeSource & { manifest(): Promise<ReadonlySet<string>> };

export interface ThemeWorkbenchOptions {
  readonly executor: QueryExecutor;
  readonly dialect: SqlDialect;
  readonly versions: FilesystemThemeVersionStore;
  readonly drafts: DraftStore;
  readonly editor: EditorService;
  readonly sourceFor: (theme: { id: string; versionRef: string }) => CompleteSource;
  readonly defaultTheme: { readonly name: string; readonly source: CompleteSource };
  readonly secret: string;
  readonly checks?: ThemeChecks;
  readonly announce: (event: { type: string; payload: Record<string, unknown> }) => Promise<void>;
}

export const newThemeId = (): string => `thm_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

/**
 * Every method runs inside the store's own context, which the caller has
 * already established: the repository reads the tenant from there.
 */
export class ThemeWorkbench {
  constructor(private readonly options: ThemeWorkbenchOptions) {}

  repository(): SqlThemeRepository {
    return new SqlThemeRepository(this.options.executor, this.options.dialect, () => randomUUID());
  }

  library(): ThemeLibraryService {
    return new ThemeLibraryService(
      this.repository(),
      this.options.versions,
      this.options.sourceFor,
      newThemeId,
    );
  }

  /** Saves the edits of one theme, leaving its role alone. */
  async save(themeId: string) {
    const theme = await this.theme(themeId);
    return new PublishService(
      this.repository(),
      this.options.versions,
      this.options.drafts,
      this.options.announce,
      this.options.checks,
    ).save({ themeId: theme.id, source: this.options.sourceFor(theme) });
  }

  /** The token that lets one theme be seen before it is published. */
  previewToken(storeId: string, themeId: string): string {
    return signPreview(this.options.secret, storeId, themeId);
  }

  async previewFor(storeId: string, query: string): Promise<ThemePreview | 'expired' | null> {
    // On every storefront request, so the common answer costs one search.
    if (!query.includes('preview_token=') && !query.includes('v=')) return null;
    const asked = new URLSearchParams(query);
    const token = asked.get('preview_token');
    const opened = openPreview(this.options.secret, storeId, token ?? asked.get('v'));
    if (!opened) return token === null ? null : 'expired';

    const theme = await this.repository().byId(opened.themeId);
    if (!theme) return 'expired';

    const designMode = asked.get('design_mode') === '1';
    const source = this.options.sourceFor(theme);
    const view = asked.get('view') ?? '';
    return {
      themeId: theme.id,
      token: token ?? this.previewToken(storeId, theme.id),
      versionRef: theme.versionRef,
      designMode,
      suffix: /^[\w-]{1,40}$/.test(view) ? view : null,
      theme: designMode ? withDrafts(source, await this.unsaved(theme, source)) : source,
    };
  }

  private async unsaved(
    theme: ThemeRecord,
    source: ThemeSource,
  ): Promise<ReadonlyMap<string, string>> {
    const files = await this.options.editor.pendingFiles({ themeId: theme.id, source });
    return new Map(files.map((file) => [file.path, file.contents]));
  }

  /** The alternate templates a record of this kind can choose, on the live theme. */
  async suffixes(type: AlternateTemplateType): Promise<readonly string[]> {
    const live = await this.repository().mainTheme();
    if (!live) return [];
    return suffixesFor(type, await this.options.sourceFor(live).manifest());
  }

  /** The same for the entries of one content type, or for their list. */
  async entrySuffixes(kind: 'metaobject' | 'metaobject-list', type: string): Promise<readonly string[]> {
    const live = await this.repository().mainTheme();
    return live ? entrySuffixesFor(kind, type, await this.options.sourceFor(live).manifest()) : [];
  }

  /** Gives a store that has no theme the one new stores open with. */
  provideDefault(): Promise<{ themeId: string } | null> {
    return new DefaultThemeService(
      this.options.defaultTheme,
      this.options.versions,
      newThemeId,
    ).provide(this.repository());
  }

  private async theme(themeId: string): Promise<ThemeRecord> {
    const theme = await this.repository().byId(themeId);
    if (!theme) {
      throw Object.assign(new Error('That theme no longer exists.'), { status: 404, code: 'not_found' });
    }
    return theme;
  }
}
