/**
 * Storefront · application/page-renderer.ts
 * Turning a request into a page: resolve, render sections, wrap in the layout.
 *
 * The order is the whole design. A JSON template is a list of sections, each
 * rendered on its own, joined into `content_for_layout`, and that string is what
 * the layout receives. A theme author never assembles a page; they write
 * sections and a layout, and the merchant decides the order between them.
 *
 * One section failing does not take the page down. A theme is untrusted code
 * and a section is the unit a merchant added, so a broken one renders as a
 * comment and the other nine still ship — a storefront missing its testimonials
 * is a bug report, and a storefront serving a 500 is lost revenue. The failure
 * is returned alongside the html rather than swallowed, so the caller can log it
 * and the editor can show it.
 * Layer: application.
 */

import {
  parseJsonTemplate,
  parseSectionGroup,
  resolveLayout,
  sectionGroupNames,
  resolveTemplate,
  type PageType,
  type TemplateSection,
} from '../domain/template-resolution';
import { themeSettingsSchema } from '../domain/editor-documents';
import { resolveFontSettings } from '../domain/font-handle';
import { placeOf, type ThemeProblem } from '../domain/theme-problem';
import type { ThemeSource } from '../domain/theme-source';
import { RenderAllocationRefused, RenderBudgetExhausted, compatMap, layoutAskedOf, problemOf, resolveColorSettings, type ThemeEngine } from '../engine';
import { escapeHtml } from '../engine/markup';
import { resolveLinkSettings } from '../domain/internal-links';
import { withoutUnavailableLinks, type StorefrontSurface } from '../domain/storefront-surface';
import {
  defaultsOf,
  NO_DEFAULTS,
  schemaOf,
  withDefaults,
  type SectionDefaults,
} from '../domain/section-defaults';
import { declaredSettings, SettingValues, withoutConnections, type DeclaredSetting } from './setting-values';
import { applySectionWrapper, wrapperFor } from '../domain/section-schema';

export interface PageRequest {
  readonly pageType: PageType;
  /** The merchant's template suffix for this record, if any. */
  readonly suffix?: string | null;
  /** The content type an entry's page or a list is about. */
  readonly type?: string | null;
  /** Drops and globals the page is rendered against. */
  readonly scope: Record<string, unknown>;
}

export interface SectionFailure {
  readonly sectionId: string;
  readonly sectionType: string;
  readonly message: string;
  /** The file and line, and the reason in words anybody may be shown. */
  readonly problem?: ThemeProblem;
}

export interface RenderedPage {
  readonly html: string;
  /** Which template was chosen, for logging and for the editor. */
  readonly templatePath: string | null;
  readonly considered: readonly string[];
  readonly missingSuffix?: string;
  readonly failures: readonly SectionFailure[];
  /** Asked for without a layout, so it may be no document at all. */
  readonly bare?: boolean;
  /** In the editor: what is said in place of each part that could not be shown. */
  readonly notices?: readonly ThemeProblem[];
}

/** The longest page, in characters, that is copied from the thread that rendered it. */
export const LARGEST_PAGE = 8 * 1024 * 1024;

/** Told what is about to be rendered. Set where a render can be stopped. */
export interface PageWatch {
  entering(template: string): void;
}

/**
 * A page given up because one of its files used the whole budget.
 *
 * Only thrown when somebody is watching. A page with a hole in it looks
 * finished to a visitor and to a search engine, so whoever can answer with an
 * earlier copy or an honest error is told instead.
 */
export class RenderAbandoned extends Error {
  constructor(
    readonly template: string,
    /** The file and line the work was in, which may be a snippet. */
    readonly where: string | null,
    readonly reason: 'time' | 'memory' | 'size',
  ) {
    super(`${template} used the whole render budget`);
    this.name = 'RenderAbandoned';
  }
}

/** Where the engine was standing: it says so at the end of its own message. */
function whereIn(error: RenderBudgetExhausted): string | null {
  const said = (error.cause as Error | undefined)?.message ?? '';
  const file = /file:\s*([^,\n]{1,200})/.exec(said)?.[1]?.trim();
  if (!file) return null;
  const line = /line:\s*(\d+)/.exec(said)?.[1];
  return line ? `${file}:${line}` : file;
}

export interface PageRendererOptions {
  /**
   * Whether a failing section explains itself in the markup.
   *
   * On in development and in the editor, off in production: a comment naming a
   * Liquid error is exactly what a theme developer needs and exactly what a
   * customer should never see.
   */
  readonly explainFailures?: boolean;
  /**
   * URL schemes other platforms use for internal links in theme settings.
   *
   * From `config/theme-compat.json`. Absent, a theme's own links render as an
   * unknown scheme and do nothing when a customer clicks them.
   */
  readonly linkSchemes?: readonly string[];
  /** Which areas this store has; links into the others are blanked (§36.2). */
  readonly surface?: StorefrontSurface;
  readonly watch?: PageWatch;
  /** Whether sections carry the names in `theme-compat.json`; see `foreign-names`. */
  readonly foreignWrapper?: boolean;
}

/** What a section's own file says about its settings. */
interface SectionMeta {
  readonly defaults: SectionDefaults;
  readonly schema: unknown;
  readonly settings: readonly DeclaredSetting[];
  readonly blocks: ReadonlyMap<string, readonly DeclaredSetting[]>;
}

function blockSettings(schema: unknown): SectionMeta['blocks'] {
  const blocks = (schema as { blocks?: unknown } | null)?.blocks;
  return new Map(
    (Array.isArray(blocks) ? blocks : [])
      .filter((block) => typeof block?.type === 'string')
      .map((block) => [block.type as string, declaredSettings(block.settings)]),
  );
}

const isEditing = (scope: Record<string, unknown>): boolean =>
  (scope.request as { design_mode?: unknown } | undefined)?.design_mode === true;

export class PageRenderer {
  constructor(
    private readonly engine: ThemeEngine,
    private readonly source: ThemeSource & { manifest(): Promise<ReadonlySet<string>> },
    private readonly options: PageRendererOptions = {},
  ) {}

  /**
   * A section's or block's settings, as a theme expects to read them.
   *
   * Three conversions, all the same fault in different clothes: a theme treats
   * a setting as something richer than the string we store. Fonts become font
   * objects, colours become colour objects, and an internal link stored with
   * another platform's URL scheme becomes a path this store actually serves.
   *
   * One method rather than three chained calls at each site, because there were
   * two sites and they had already drifted once.
   */
  /**
   * What each section type's schema says its settings default to.
   *
   * Cached per renderer, and read lazily: only the sections a page actually
   * renders are parsed, and the file is one the engine is about to read anyway.
   * A whole-theme read at construction would parse seventy schemas to render
   * the four sections on a page.
   */
  private readonly defaults = new Map<string, SectionMeta>();

  /** Whether this page is the editor's preview, and what it could not show there. */
  private editing = false;
  private readonly notices: ThemeProblem[] = [];

  /**
   * Whether this page has already been cut off by the render ceiling.
   *
   * The ceiling (**B82-033**) bounds one render, and a page is several: the
   * template, every section, every section in every group the layout asks for,
   * and the layout. `renderOne` catches a failure and renders the next section
   * — correctly, since one broken section must not take a storefront down —
   * which means a theme with a runaway `{% for %}` in a snippet twenty sections
   * use would pay the ceiling twenty times over. The ceiling would bound a
   * section and not a page, and a page is what holds the worker thread.
   *
   * So the first time a render is cut off, the remaining SECTIONS are abandoned
   * rather than each being given its own full budget. The layout still renders:
   * at worst that is one more ceiling, and a merchant looking at a header and a
   * footer with a hole between them can see what happened, where a blank
   * response tells them nothing. The page's total is bounded by a small
   * constant times the ceiling rather than by how many sections the merchant
   * added.
   *
   * A renderer is built per request, beside the engine it renders through, so
   * this latches for one page and no longer.
   */
  private exhausted = false;

  private async defaultsFor(type: string): Promise<SectionMeta> {
    const cached = this.defaults.get(type);
    if (cached) return cached;

    const liquid = await this.source.read(`sections/${type}.liquid`);
    const schema = liquid === null ? null : schemaOf(liquid);
    const resolved = {
      defaults: schema === null ? NO_DEFAULTS : defaultsOf(schema),
      schema,
      settings: declaredSettings((schema as { settings?: unknown } | null)?.settings),
      blocks: blockSettings(schema),
    };
    this.defaults.set(type, resolved);
    return resolved;
  }

  private resolveSettings(settings: Record<string, unknown>): Record<string, unknown> {
    const resolved = resolveLinkSettings(
      resolveColorSettings(resolveFontSettings(settings)),
      this.options.linkSchemes ?? [],
    );
    return this.options.surface
      ? withoutUnavailableLinks(resolved, this.options.surface)
      : resolved;
  }

  /** Settings as a theme reads them: links and colours, then records and fields. */
  private async settingsFor(
    values: SettingValues,
    declared: readonly DeclaredSetting[],
    stored: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return values.over(declared, stored, this.resolveSettings(withoutConnections(declared, stored)));
  }

  /** The settings of one section and its blocks, by block. */
  private async readySettings(section: TemplateSection, values: SettingValues) {
    const meta = await this.defaultsFor(section.type);
    const [own, blocks] = await Promise.all([
      this.settingsFor(values, meta.settings, withDefaults(meta.defaults.settings, section.settings)),
      Promise.all(
        section.blocks.map((block) =>
          this.settingsFor(
            values,
            meta.blocks.get(block.type) ?? [],
            withDefaults(meta.defaults.blocks[block.type] ?? {}, block.settings),
          ),
        ),
      ),
    ]);
    return { own, blocks: new Map(section.blocks.map((block, at) => [block, blocks[at]!] as const)) };
  }

  /**
   * The theme's own settings, with its pictures and videos as the files they
   * name. The schema is only read when a setting holds an address of a file.
   */
  private async withThemeFiles(scope: Record<string, unknown>): Promise<Record<string, unknown>> {
    const settings = scope.settings as Record<string, unknown> | undefined;
    const holdsFile = Object.values(settings ?? {}).some((value) => typeof value === 'string' && value.includes('/files/'));
    if (!settings || !holdsFile) return scope;
    try {
      const { settings: all } = themeSettingsSchema(await this.source.read('config/settings_schema.json'));
      const files = await new SettingValues(scope, this.engine.escaped).files(declaredSettings(all), settings);
      return { ...scope, settings: { ...settings, ...files } };
    } catch {
      // A schema nobody can read: the addresses are shown as they were typed.
      return scope;
    }
  }

  async render(asked: PageRequest): Promise<RenderedPage> {
    const request = { ...asked, scope: await this.withThemeFiles(asked.scope) };
    this.editing = isEditing(asked.scope);
    const available = await this.source.manifest();
    const choice = resolveTemplate(
      { pageType: request.pageType, suffix: request.suffix ?? null, type: request.type ?? null },
      available,
    );

    const failures: SectionFailure[] = [];

    if (!choice.path) {
      // No template at all. The theme is incomplete rather than the request
      // being wrong, so it is reported as such instead of rendering a 404 page
      // the theme also does not have.
      return {
        html: '',
        templatePath: null,
        considered: choice.considered,
        ...(choice.missingSuffix ? { missingSuffix: choice.missingSuffix } : {}),
        failures: [
          {
            sectionId: '',
            sectionType: request.pageType,
            message: `no template for "${request.pageType}" (looked for ${choice.considered.join(', ')})`,
          },
        ],
      };
    }

    const source = await this.source.read(choice.path);
    if (source === null) {
      throw new Error(`${choice.path} was listed by the theme but could not be read`);
    }

    let body: string;
    let layoutPath: string | null = 'layout/theme.liquid';

    if (choice.format === 'json') {
      const template = parseJsonTemplate(choice.path, source);
      layoutPath = template.layout;
      body = await this.renderSections(template.sections, request.scope, failures);
    } else {
      // A Liquid template is the page body directly — the pre-2.0 model, still
      // valid and still used for `404` and `gift_card` in most themes.
      body = await this.renderOne(
        () => this.engine.renderFile(choice.path as string, request.scope),
        { id: choice.path, type: 'template' },
        failures,
      );
      const asked = layoutAskedOf(this.engine);
      try {
        layoutPath = resolveLayout(asked);
      } catch {
        // No name a file could have. Treated as a layout the theme lacks.
        failures.push({ sectionId: '', sectionType: 'layout', message: `layout "${asked}" does not exist in this theme` });
        return this.done(body, choice, failures);
      }
    }

    if (!layoutPath) return { ...this.done(body, choice, failures), bare: true };

    const layoutSource = await this.source.read(layoutPath);
    if (layoutSource === null) {
      // A template naming a layout the theme lacks. The body is real, so it is
      // served rather than discarded, and the failure says what was missing.
      failures.push({
        sectionId: '',
        sectionType: 'layout',
        message: `layout "${layoutPath}" does not exist in this theme`,
      });
      return this.done(body, choice, failures);
    }

    /**
     * The section GROUPS the layout asks for, rendered before it is (**B40-005**).
     *
     * `{% sections 'group-header' %}` read `section_groups.<name>` out of the
     * scope and returned `''` when it was absent — and nothing in the platform
     * ever put anything there. `renderSectionGroup` below was written, tested
     * and called by nobody but its two tests.
     *
     * So every storefront page shipped with **no header, no navigation, no
     * announcement bar and no footer**: the layout's `{% sections %}` calls all
     * rendered empty, silently, on every store. Two green tests said the
     * mechanism worked — B31-004's shape exactly, a unit test proving a method
     * nothing calls.
     *
     * The names come from the LAYOUT rather than a list kept somewhere else,
     * because the layout is what decides which groups a theme has. Reading them
     * out of the source it has already loaded means a theme that adds a group
     * gets it without the platform being told.
     */
    const groups: Record<string, string> = {};
    for (const name of sectionGroupNames(layoutSource)) {
      const group = await this.renderSectionGroup(name, request.scope);
      groups[name] = group.html;
      failures.push(...group.failures);
    }

    const html = await this.renderOne(
      () =>
        this.engine.renderFile(layoutPath as string, {
          ...request.scope,
          content_for_layout: body,
          content_for_header: request.scope.content_for_header ?? '',
          section_groups: groups,
        }),
      { id: layoutPath, type: 'layout' },
      failures,
    );

    return this.done(html, choice, failures);
  }

  /**
   * Renders a named section group — a header or footer shared by every page.
   *
   * Exposed separately because the layout asks for these through
   * `{% sections %}` rather than the template listing them.
   */
  async renderSectionGroup(
    name: string,
    scope: Record<string, unknown>,
  ): Promise<{ html: string; failures: readonly SectionFailure[] }> {
    const path = `sections/${name}.json`;
    const source = await this.source.read(path);
    if (source === null) return { html: '', failures: [] };

    const failures: SectionFailure[] = [];
    const html = await this.renderSections(parseSectionGroup(path, source), scope, failures);
    return { html, failures };
  }

  /**
   * One section on its own, for the section-rendering endpoint.
   *
   * A theme's JavaScript fetches a URL with `?section_id=…` and drops the
   * response into the page — the related-products carousel, a cart drawer after
   * an add, a facet result. It is how a theme updates part of a page without
   * building the markup twice, once in Liquid and once in JavaScript.
   *
   * Rendered WITHOUT the layout, deliberately: the caller is splicing this into
   * a document that already has a `<head>`, and returning one would put a
   * second `<html>` inside the first.
   *
   * The section id is attacker-controlled — it arrives in a query string — so it
   * goes through `confinePath` like every other theme read rather than being
   * concatenated into a filename.
   */
  async renderSectionAlone(
    type: string,
    scope: Record<string, unknown>,
  ): Promise<{ html: string; found: boolean }> {
    const path = `sections/${type}.liquid`;

    let exists = false;
    try {
      exists = await this.source.exists(path);
    } catch {
      // `confinePath` refused the name: not a section, so not found.
      return { html: '', found: false };
    }
    if (!exists) return { html: '', found: false };

    const failures: SectionFailure[] = [];
    const html = await this.renderSections(
      [{ id: type, type, settings: {}, blocks: [], disabled: false }],
      await this.withThemeFiles(scope),
      failures,
    );

    return { html, found: true };
  }

  private async renderSections(
    sections: readonly TemplateSection[],
    scope: Record<string, unknown>,
    failures: SectionFailure[],
  ): Promise<string> {
    const rendered: string[] = [];
    // Only the editor needs to know which markup is which block.
    const editing = isEditing(scope);

    // All of them first, so that what they name is read in one go.
    const values = new SettingValues(scope, this.engine.escaped);
    const ready = new Map(
      sections
        .filter((section) => !section.disabled)
        .map((section) => {
          const settings = this.readySettings(section, values);
          // Awaited where the section is rendered, and so its failure alone.
          settings.catch(() => undefined);
          return [section, settings] as const;
        }),
    );

    for (const [index, section] of sections.entries()) {
      // A disabled section is one the merchant switched off in the editor. It
      // stays in the file so its settings survive being switched back on.
      if (section.disabled) continue;

      /**
       * The page's budget is gone, so the rest of it is not attempted.
       *
       * Named as its own failure rather than left as silence, because a section
       * that is missing from a page and says nothing about why is the shape of
       * bug this module has shipped twice (**B40-005**, **B31-004**).
       */
      if (this.exhausted) {
        failures.push({
          sectionId: section.id,
          sectionType: section.type,
          message: 'not rendered: an earlier section used the whole page render budget',
        });
        continue;
      }

      const meta = await this.defaultsFor(section.type);

      const html = await this.renderOne(
        async () => {
          const settings = await ready.get(section)!;
          return this.engine.renderFile(`sections/${section.type}.liquid`, scope, {
            /**
             * Ambient, not scope, so a snippet the section delegates to can see
             * it — `{% render %}` isolates the scope, and the reference theme's
             * hero section is one line: `{% render 'hero' %}`. Passed as scope
             * it rendered `id="Hero--"` with an empty block loop, which looks
             * like a section that ran and produced nothing.
             */
            section: {
              id: section.id,
              type: section.type,
              /**
               * Font handles become font objects here too.
               *
               * A `font_picker` in a SECTION's schema stores the same
               * `dm_sans_n4` string as one in the theme's settings, and a theme
               * reads it the same way — so a section that sets its own
               * typography rendered `font-family: , ;`, which browsers discard.
               * Theme settings alone were not enough.
               */
              /**
               * Defaults first, the template's own values on top.
               *
               * A template writing `"settings": {}` means "use the defaults",
               * not "this section has no settings" — see `domain/section-defaults`.
               */
              settings: settings.own,
              ...(editing ? { editor_attributes: `data-section-id="${escapeAttribute(section.id)}"` } : {}),
              blocks: section.blocks.filter((block) => block.disabled !== true).map((block, position) => ({
                ...block,
                ...(editing ? { editor_attributes: `data-block-id="${escapeAttribute(block.id)}"` } : {}),
                settings: settings.blocks.get(block),
                index: position,
              })),
              index,
            },
          });
        },
        section,
        failures,
      );

      /**
       * The wrapper the schema asked for (**B82-045**).
       *
       * Applied after the section renders, including when it failed: a hole
       * where a section should be still occupies the slot the layout CSS
       * selects, and a missing wrapper would make the next section look like
       * the first.
       */
      rendered.push(
        applySectionWrapper(
          html,
          wrapperFor(
            section.id,
            meta.schema,
            this.options.foreignWrapper ? compatMap().sectionWrapper : null,
          ),
        ),
      );
    }

    return rendered.join('\n');
  }

  /**
   * Renders one thing, converting a failure into a recorded one.
   *
   * The isolation boundary. Everything a theme can get wrong — a missing
   * snippet, a filter on the wrong type, an unclosed tag — surfaces here as a
   * failure attached to the section that caused it, rather than as an exception
   * that loses the other nine sections along with it.
   */
  private async renderOne(
    render: () => Promise<string>,
    section: { id: string; type: string },
    failures: SectionFailure[],
  ): Promise<string> {
    // A section is known by its type; a template and a layout by their path.
    const file = section.id.includes('/') ? section.id : `sections/${section.type}.liquid`;
    this.options.watch?.entering(file);
    try {
      const html = await render();
      // Here rather than on the finished page, where only the layout is left to blame.
      if (this.options.watch && html.length > LARGEST_PAGE) {
        throw new RenderAbandoned(file, null, 'size');
      }
      return html;
    } catch (error) {
      if (error instanceof RenderAbandoned) throw error;
      if (this.options.watch && error instanceof RenderBudgetExhausted) {
        const reason = error instanceof RenderAllocationRefused ? 'memory' : 'time';
        throw new RenderAbandoned(file, whereIn(error), reason);
      }

      /**
       * A render that ran out of budget is the one failure that says something
       * about the rest of the page rather than only about this section — see
       * `exhausted`.
       *
       * Caught on the SUPERTYPE, which covers both the time ceiling and the
       * allocation ceiling (**B82-046**). Naming one of them here would have
       * left the other bounding a section instead of a page, which for the
       * allocation ceiling is the more expensive mistake of the two: forty
       * sections sharing one runaway snippet would each be allowed the whole
       * allowance, and the thing being allowed is heap.
       */
      if (error instanceof RenderBudgetExhausted) this.exhausted = true;

      const message = (error as Error).message.split('\n')[0] ?? 'unknown error';
      const problem = problemOf(error, file);
      failures.push({ sectionId: section.id, sectionType: section.type, message, problem });

      // Whoever is arranging the page is told, where the section would be. A visitor never is.
      if (this.editing) return problemNotice(problem, this.notices.push(problem) - 1);
      return this.options.explainFailures
        // slow-pattern: one line of an error, on a render thread that is stopped when it takes too long.
        ? `<!-- section "${section.type}" failed to render: ${message.replace(/--+>/g, '')} -->`
        : '';
    }
  }

  private done(
    html: string,
    choice: ReturnType<typeof resolveTemplate>,
    failures: readonly SectionFailure[],
  ): RenderedPage {
    return {
      html,
      templatePath: choice.path,
      considered: choice.considered,
      ...(choice.missingSuffix ? { missingSuffix: choice.missingSuffix } : {}),
      failures,
      ...(this.editing ? { notices: this.notices } : {}),
    };
  }
}

/**
 * Stands in the editor's preview for what could not be shown. The words are
 * put into the editor's own language there; these are for a page without it.
 */
function problemNotice(problem: ThemeProblem, at: number): string {
  return (
    `<div data-theme-problem="${at}" role="note" style="box-sizing:border-box;margin:8px;padding:12px 16px;border:2px dashed #8e1f0b;` +
    'border-radius:8px;background:#fee9e8;color:#5f1412;font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere">' +
    `${escapeHtml(`${placeOf(problem)}: ${problem.reason}`)}</div>`
  );
}

/** An id from a theme file, as the value of an attribute. */
function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
