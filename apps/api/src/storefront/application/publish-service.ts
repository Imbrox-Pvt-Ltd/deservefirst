/**
 * Storefront · application/publish-service.ts
 * Publishing a theme: check it renders, write a version, move the pointer.
 *
 * The order is the whole safety property. A publish that wrote first and
 * checked afterwards would have already broken the store by the time it
 * noticed; checking first means the worst outcome is a merchant being told no.
 *
 *   1. gather the draft
 *   2. RENDER every affected template against it — refuse if any fails
 *   3. write an immutable version
 *   4. move the theme's pointer and its role, in one transaction
 *   5. clear the draft, announce the publish
 *
 * Step 2 is what separates this from a file copy. A theme that throws on the
 * product template is a store that cannot sell anything, and the merchant is
 * right here with the editor open — the one moment when telling them costs
 * nothing at all.
 * Layer: application.
 */

import {
  decidePublish,
  failureOf,
  planPublish,
  planRollback,
  PublishError,
  suffixOf,
  templateNameOf,
  type PreflightResult,
  type PublishFailure,
  type RoleChange,
  type ThemeFile,
  type ThemeProblem,
  type ThemeRecord,
  type ThemeSource,
} from '../domain';
import { createThemeEngine, defaultContext } from '../engine';
import { STOREFRONT_EVENTS } from '../events';
import { PageRenderer, type PageWatch } from './page-renderer';
import type { ThemeChecks } from './theme-checks';
import { isRead, themeProblems } from './theme-syntax';
import { versionRefInTurns } from './version-ref';
import { withDrafts, type DraftStore, type EditorSession } from './editor-service';

/**
 * Immutable storage for theme versions.
 *
 * `write` takes a full file set and a reference derived from it, so writing the
 * same content twice is the same version rather than a second copy. Nothing
 * here can modify an existing version — that is what makes a rollback a
 * pointer move rather than a restore.
 */
export interface ThemeVersionStore {
  write(themeId: string, versionRef: string, files: readonly ThemeFile[]): Promise<void>;
  /** Whether this exact content is already stored. */
  has(themeId: string, versionRef: string): Promise<boolean>;
  /** A source reading one version, for rendering a check or serving a store. */
  sourceFor(themeId: string, versionRef: string): ThemeSource & { manifest(): Promise<ReadonlySet<string>> };
}

export interface ThemeRepository {
  byId(themeId: string): Promise<ThemeRecord | null>;
  mainTheme(): Promise<ThemeRecord | null>;
  /**
   * Applies the role change in ONE transaction.
   *
   * The signature is deliberately a single call: a publish that demoted and
   * promoted in two statements has a window where a store has no live theme, or
   * two.
   */
  applyRoleChange(change: RoleChange): Promise<void>;
  /** Serves new files from a theme without changing whether it is live. */
  pointTo?(themeId: string, versionRef: string): Promise<boolean>;
  history(themeId: string): Promise<readonly { versionRef: string; publishedAt: string }[]>;
}

export interface PublishResult {
  readonly versionRef: string;
  readonly preflight: PreflightResult;
  /** False when the content was identical and nothing needed writing. */
  readonly changed: boolean;
}

export class PublishService {
  constructor(
    private readonly themes: ThemeRepository,
    private readonly versions: ThemeVersionStore,
    private readonly drafts: DraftStore,
    private readonly announce: (event: { type: string; payload: Record<string, unknown> }) => Promise<void>,
    /** Where the check runs, when it must not run here. */
    private readonly checks?: ThemeChecks,
  ) {}

  /**
   * Renders the affected templates without publishing anything.
   *
   * Exposed on its own so the editor can show "this will publish cleanly"
   * before a merchant commits — the check is the valuable part, and making them
   * press publish to find out would waste it.
   */
  async preflight(
    session: EditorSession,
    files: readonly { path: string; contents: string }[],
    watch?: PageWatch,
    /** Reads every file as well, and not only what these templates use. */
    whole = false,
  ): Promise<PreflightResult> {
    const source = withDrafts(
      session.source as ThemeSource & { manifest(): Promise<ReadonlySet<string>> },
      new Map(files.map((file) => [file.path, file.contents])),
    );

    const engine = createThemeEngine(defaultContext(), { source });
    const renderer = new PageRenderer(engine, source, { watch });

    const results: {
      template: string;
      error: string | null;
      sectionFailures: { section: string; reason: string; problem?: ThemeProblem }[];
    }[] = [];

    for (const file of files) {
      if (!file.path.startsWith('templates/')) continue;
      const { pageType, suffix, type } = pageOf(file.path);

      try {
        const page = await renderer.render({ pageType, suffix, type, scope: previewScope() });
        results.push({
          template: file.path,
          error: page.templatePath ? null : 'the theme has no template for this page',
          /**
           * Section failures are passed on with their reasons, not counted.
           *
           * `decidePublish` needs the reason to tell a theme bug from an
           * artefact of checking with no data — counting them would force it to
           * choose between blocking every real theme and blocking none.
           */
          sectionFailures: page.failures.map((failure) => ({
            section: failure.sectionType,
            reason: failure.message,
            problem: failure.problem,
          })),
        });
      } catch (error) {
        results.push({
          template: file.path,
          error: (error as Error).message.split('\n')[0] ?? 'render failed',
          sectionFailures: [],
        });
      }
    }

    const decision = decidePublish(results);
    return whole ? { ...decision, broken: await this.brokenFiles(source, watch) } : decision;
  }

  private async brokenFiles(
    source: ThemeSource & { manifest(): Promise<ReadonlySet<string>> },
    watch?: PageWatch,
  ): Promise<readonly PublishFailure[]> {
    const files: { path: string; contents: string }[] = [];
    for (const path of await source.manifest()) {
      const contents = isRead(path) ? await source.read(path) : null;
      if (contents !== null) files.push({ path, contents });
    }
    return themeProblems(files, (path) => watch?.entering(path)).map(failureOf);
  }

  /**
   * A theme visitors do not see yet goes live with a broken file only when
   * whoever publishes it was told which, and said to go on.
   */
  private assertToldOf(preflight: PreflightResult, accepted: boolean): void {
    if (accepted || !preflight.broken?.length) return;
    throw new PublishError(
      'has_errors',
      `Parts of this theme cannot be shown: ${preflight.broken.length} file(s) have errors. Nothing was changed.`,
      preflight.broken,
    );
  }

  /** `accepted`: whoever asks was told what is broken. */
  async publish(session: EditorSession, accepted = false): Promise<PublishResult> {
    const theme = await this.themes.byId(session.themeId);
    if (!theme) throw new PublishError('not_found', 'That theme no longer exists');

    const pending = await this.pendingFiles(session);
    if (pending.length === 0) {
      throw new PublishError('nothing_to_publish', 'There are no unpublished changes');
    }

    /**
     * The check, before anything is written.
     *
     * A publish that wrote first would already have broken the store by the
     * time it noticed.
     */
    const preflight = await this.checked(theme, session, pending, theme.role !== 'main');
    if (!preflight.ok) {
      throw new PublishError(
        'would_break',
        `Publishing would break ${preflight.failures.length} template(s). Nothing was changed.`,
        preflight.failures,
      );
    }

    this.assertToldOf(preflight, accepted);

    // The full file set, not only what changed: a version must be complete or
    // it cannot be served on its own.
    const files = await this.completeFileSet(session, pending);
    const versionRef = await versionRefInTurns(files);

    /**
     * Content-addressed, so republishing identical content writes nothing.
     *
     * A merchant who opens the editor, changes their mind and publishes anyway
     * should not create a second copy of the same bytes — and the reference
     * staying the same is what keeps the history readable.
     */
    const changed = !(await this.versions.has(session.themeId, versionRef));
    if (changed) await this.versions.write(session.themeId, versionRef, files);

    const change = planPublish(theme, await this.themes.mainTheme(), versionRef);
    await this.themes.applyRoleChange(change);

    // Only once the pointer has moved. Clearing earlier would lose a merchant's
    // work if the transaction failed.
    for (const file of pending) await this.drafts.discard(session.themeId, file.path);

    await this.announce({
      type: STOREFRONT_EVENTS.themePublished,
      payload: {
        themeId: theme.id,
        versionRef,
        previousThemeId: change.demote?.themeId ?? null,
        templates: preflight.checked,
      },
    });

    return { versionRef, preflight, changed };
  }

  /**
   * Makes an already-stored theme the live one.
   *
   * A different operation from `publish`, and keeping them apart is the point.
   * `publish` means "write MY unsaved edits into the live theme" and refuses
   * when there are none — which is correct there and useless here: an installed
   * theme has no drafts by definition, so the install path could store a theme
   * and never activate it. An install nobody can switch to is half a feature.
   *
   * Still preflighted. A theme that came from an archive has been checked for
   * shape and for names, but not rendered — and "does every template actually
   * render" is a question only a render answers. The check runs against the
   * theme being promoted, before the pointer moves.
   */
  async makeLive(themeId: string, from?: ThemeSource, accepted = false): Promise<PublishResult> {
    const theme = await this.themes.byId(themeId);
    if (!theme) throw new PublishError('not_found', 'That theme no longer exists');

    const live = await this.themes.mainTheme();
    if (live?.id === themeId) {
      // Not an error worth failing on: the merchant wanted this theme live and
      // it is. Reported as unchanged rather than refused.
      return { versionRef: theme.versionRef, preflight: { ok: true, failures: [], checked: [], warnings: [] }, changed: false };
    }

    const session: EditorSession = {
      themeId: theme.id,
      // A theme still served from its own folder has no stored version to read.
      source: from ?? this.versions.sourceFor(theme.id, theme.versionRef),
    };

    const preflight = await this.checked(theme, session, await this.templatesOf(session), true);
    if (!preflight.ok) {
      throw new PublishError(
        'would_break',
        `This theme fails to render ${preflight.failures.length} template(s), so it was not made live. Nothing was changed.`,
        preflight.failures,
      );
    }

    this.assertToldOf(preflight, accepted);

    await this.themes.applyRoleChange(
      planPublish(theme, live, theme.versionRef),
    );

    await this.announce({
      type: STOREFRONT_EVENTS.themePublished,
      payload: {
        themeId: theme.id,
        versionRef: theme.versionRef,
        previousThemeId: live?.id ?? null,
        templates: preflight.checked,
      },
    });

    return { versionRef: theme.versionRef, preflight, changed: true };
  }

  /**
   * Points the live theme back at its previous version.
   *
   * The previous VERSION of the live theme, not the previously-live theme —
   * those differ when a merchant published edits to the theme that was already
   * live, which is the usual case. Rolling back should undo the edit.
   */
  async rollback(): Promise<{ themeId: string; versionRef: string }> {
    const live = await this.themes.mainTheme();
    if (!live) throw new PublishError('not_found', 'This store has no live theme');

    const target = planRollback(live, await this.themes.history(live.id));
    await this.themes.applyRoleChange({
      promote: { themeId: target.themeId, versionRef: target.versionRef },
      demote: null,
    });

    await this.announce({
      type: STOREFRONT_EVENTS.themePublished,
      payload: { themeId: target.themeId, versionRef: target.versionRef, rolledBack: true },
    });

    return target;
  }

  /** The check, on another thread where there is one. */
  private checked(
    theme: ThemeRecord,
    session: EditorSession,
    files: readonly { path: string; contents: string }[],
    whole = false,
  ): Promise<PreflightResult> {
    return this.checks?.publish(theme, files, whole) ?? this.preflight(session, files, undefined, whole);
  }

  /** Every page template of a theme, so going live checks the whole of it. */
  private async templatesOf(session: EditorSession): Promise<{ path: string; contents: string }[]> {
    const files: { path: string; contents: string }[] = [];
    for (const name of await session.source.list('templates')) {
      const contents = await session.source.read(`templates/${name}`);
      if (contents !== null) files.push({ path: `templates/${name}`, contents });
    }
    return files;
  }

  /**
   * Writes the edits into the theme they were made in, live or not.
   *
   * Editing a theme that is not live must not make it live: a merchant
   * preparing next month's design is saving their work, not launching it.
   */
  async save(session: EditorSession): Promise<PublishResult> {
    const theme = await this.themes.byId(session.themeId);
    if (!theme) throw new PublishError('not_found', 'That theme no longer exists');
    if (theme.role === 'main' || !this.themes.pointTo) return this.publish(session);

    const pending = await this.pendingFiles(session);
    if (pending.length === 0) {
      throw new PublishError('nothing_to_publish', 'There are no unsaved changes');
    }
    const preflight = await this.checked(theme, session, pending);
    if (!preflight.ok) {
      throw new PublishError(
        'would_break',
        `Saving would break ${preflight.failures.length} template(s). Nothing was changed.`,
        preflight.failures,
      );
    }

    const files = await this.completeFileSet(session, pending);
    const versionRef = await versionRefInTurns(files);
    const changed = !(await this.versions.has(theme.id, versionRef));
    if (changed) await this.versions.write(theme.id, versionRef, files);
    if (!(await this.themes.pointTo(theme.id, versionRef))) {
      throw new PublishError('not_found', 'That theme no longer exists');
    }
    for (const file of pending) await this.drafts.discard(theme.id, file.path);
    return { versionRef, preflight, changed };
  }

  private async pendingFiles(session: EditorSession): Promise<readonly { path: string; contents: string }[]> {
    const paths = await this.drafts.pending(session.themeId);
    const files: { path: string; contents: string }[] = [];

    for (const path of paths) {
      const draft = await this.drafts.read(session.themeId, path);
      if (!draft) continue;
      const { serialiseTemplate } = await import('../domain');
      files.push({ path, contents: serialiseTemplate(draft) });
    }
    return files;
  }

  /**
   * Every file the version needs: the theme's own, with the draft overlaid.
   *
   * A version holding only the changed templates could not be served by itself,
   * so rolling back to it would produce a store with no layout.
   */
  private async completeFileSet(
    session: EditorSession,
    pending: readonly { path: string; contents: string }[],
  ): Promise<readonly ThemeFile[]> {
    const source = session.source as ThemeSource & { manifest(): Promise<ReadonlySet<string>> };
    const overlay = new Map(pending.map((file) => [file.path, file.contents]));
    const files: ThemeFile[] = [];

    for (const path of await source.manifest()) {
      // An image read as text comes back as a different file, and the first
      // publish used to break every picture a theme shipped with.
      const contents =
        overlay.get(path) ??
        (!TEXT_FILE.test(path) && source.readBytes
          ? await source.readBytes(path)
          : await source.read(path));
      if (contents !== null && contents !== undefined) files.push({ path, contents });
    }

    // A draft for a template the theme does not have yet is still part of it.
    for (const [path, contents] of overlay) {
      if (!files.some((file) => file.path === path)) files.push({ path, contents });
    }

    return files;
  }
}

/** `templates/product.wholesale.json` → `product`, `wholesale`. */
function pageOf(path: string): { pageType: never; suffix: string | null; type: string | null } {
  const type = /^templates\/metaobject(?:-list)?\/([^./]+)/.exec(path)?.[1] ?? null;
  return { pageType: (templateNameOf(path) || 'index') as never, suffix: suffixOf(path), type };
}

/** Everything that is markup or data. The rest is bytes, and stays bytes. */
const TEXT_FILE = /\.(liquid|json|js|mjs|css|scss|md|txt|map|svg)$/i;

/**
 * Enough scope for a template to render during a check.
 *
 * Deliberately empty of records: the check asks "does this template parse and
 * execute", not "does it look right with real data". Loading a product would
 * make the check depend on the catalogue having one, so a new store could never
 * publish.
 */
function previewScope(): Record<string, unknown> {
  return {
    shop: { name: 'Preview', domain: 'preview.test', currency: 'USD' },
    settings: {},
    request: { path: '/', page_type: 'index', design_mode: true },
  };
}
