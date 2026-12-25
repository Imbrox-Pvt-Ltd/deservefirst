/**
 * Core · dashboard/dashboard.service.ts
 * Composes a dashboard from whatever the loaded modules contribute (§31.2).
 *
 * Home is not a screen that knows about products, requests and stock. It is a
 * slot, and the modules that own those things declare what belongs in it. That
 * is the same argument as navigation and settings, applied to the first screen
 * a merchant sees: enabling a module makes its card appear, disabling one makes
 * it vanish, and nobody edits a dashboard file to make either happen.
 *
 * A widget resolves to a NUMBER the module computes. Core never queries a
 * module's tables to build a card — that would be the one place in the platform
 * where the boundary is crossed for convenience, and it is exactly how "one
 * quick join" becomes the reason a module cannot be removed.
 * Layer: core.
 */

import type { DashboardWidgetDeclaration, StoreId } from '@deservefirst/contracts';

import type { ModuleRegistry } from '../module-registry/registry';

/** One thing a merchant has or has not done yet, and where they would do it. */
export interface SetupStep {
  readonly id: string;
  readonly label: string;
  readonly description: string | null;
  /**
   * Answered from real state, never remembered.
   *
   * A stored "dismissed the setup guide" flag is how these end up claiming a
   * shop has products because somebody clicked a box in 2024. Each step asks
   * the question again on every render, so a deleted product un-ticks itself.
   */
  readonly done: boolean;
  readonly href: string | null;
  /** What doing it takes. Somebody without it is not shown the step. */
  readonly permission?: string;
  /** The words of its button, as a catalogue key. */
  readonly action?: string;
  /** Which drawing goes with it, by name. The admin has a plain one for a name it does not know. */
  readonly art?: string;
}

/** One record of a `list` widget: enough to recognise it and to open it. */
export interface DashboardRow {
  readonly id: string;
  /** Somebody's own words, never translated. */
  readonly title: string;
  readonly status: { readonly label: string; readonly tone: 'success' | 'info' | 'attention' } | null;
  readonly at: string | null;
  readonly href: string;
}

/** What a module supplies to answer its own widgets. */
export interface MetricProvider {
  readonly moduleId: string;
  /** Metric key → the value, for the store in the active request context. */
  readonly metrics: Readonly<Record<string, () => Promise<number>>>;
  /** Checklist key → its steps, for widgets declared as `kind: 'checklist'`. */
  readonly checklists?: Readonly<Record<string, () => Promise<readonly SetupStep[]>>>;
  /** Rows key → its records, for widgets declared as `kind: 'list'`. */
  readonly lists?: Readonly<Record<string, () => Promise<readonly DashboardRow[]>>>;
  /** Link key → an address outside the admin, for widgets declared as `kind: 'action'`. */
  readonly links?: Readonly<Record<string, () => Promise<string | null>>>;
}

export interface ResolvedWidget {
  readonly id: string;
  readonly moduleId: string;
  readonly label: string;
  readonly description: string | null;
  readonly size: DashboardWidgetDeclaration['size'];
  readonly format: NonNullable<DashboardWidgetDeclaration['format']>;
  readonly href: string | null;
  /** Null when the metric could not be produced — see below. */
  readonly value: number | null;
  /** Set when the value is null, so the card can say why rather than show a gap. */
  readonly unavailable: string | null;
  readonly kind: NonNullable<DashboardWidgetDeclaration['kind']>;
  /** Present only on a checklist widget. */
  readonly steps: readonly SetupStep[] | null;
  /** Present only on a list widget. */
  readonly rows: readonly DashboardRow[] | null;
  readonly icon: string | null;
  /** The address leaves the admin. */
  readonly external: boolean;
}

export interface DashboardOptions {
  readonly registry: ModuleRegistry;
  readonly providers: readonly MetricProvider[];
  /** Whether this module is available to this store right now. */
  isModuleAvailable(storeId: StoreId, moduleId: string): Promise<boolean>;
}

export class DashboardService {
  constructor(private readonly options: DashboardOptions) {}

  /**
   * The widgets for one slot, in order, for one store and one set of grants.
   *
   * Three filters, and each removes a different kind of "should not be here":
   * the module must be available to this store, the viewer must hold the
   * permission, and the metric must actually resolve.
   */
  async compose(
    slot: string,
    storeId: StoreId,
    permissions: ReadonlySet<string>,
  ): Promise<readonly ResolvedWidget[]> {
    const declared = this.options.registry
      .dashboards()
      .filter((entry) => entry.item.slot === slot);

    const byModule = new Map(this.options.providers.map((provider) => [provider.moduleId, provider]));
    const resolved: ResolvedWidget[] = [];

    for (const entry of declared) {
      const needs = [entry.item.permission, ...(entry.item.alsoNeeds ?? [])];
      if (!needs.every((permission) => permissions.has(permission))) continue;
      if (!(await this.options.isModuleAvailable(storeId, entry.moduleId))) continue;

      const widget = await this.resolve(entry.moduleId, entry.item, byModule.get(entry.moduleId));
      const steps = widget.steps?.filter((step) => !step.permission || permissions.has(step.permission));
      // A guide with no step left for this person is no card.
      if (steps && steps.length === 0 && widget.steps!.length > 0) continue;
      // A way to nowhere is not offered.
      if (widget.kind === 'action' && !widget.href) continue;
      resolved.push(steps ? { ...widget, steps } : widget);
    }

    return resolved.sort(
      (a, b) => positionOf(declared, a) - positionOf(declared, b) || a.label.localeCompare(b.label),
    );
  }

  private async resolve(
    moduleId: string,
    widget: DashboardWidgetDeclaration,
    provider: MetricProvider | undefined,
  ): Promise<ResolvedWidget> {
    const base = {
      id: widget.id,
      moduleId,
      label: widget.label,
      description: widget.description ?? null,
      size: widget.size,
      format: widget.format ?? ('number' as const),
      href: widget.href ?? null,
      kind: widget.kind ?? ('metric' as const),
      steps: null,
      rows: null,
      icon: widget.icon ?? null,
      external: Boolean(widget.link),
    };

    if (base.kind === 'action') {
      // One address that cannot be read costs its own button and nothing else.
      const link = widget.link ? await provider?.links?.[widget.link]?.().catch(() => null) : null;
      return { ...base, href: link ?? base.href, value: null, unavailable: null };
    }

    if (base.kind === 'list') {
      const rows = widget.rows ? provider?.lists?.[widget.rows] : undefined;
      if (!rows) {
        return {
          ...base,
          value: null,
          unavailable: `The ${moduleId} module declares this list but supplies no "${widget.rows}" rows.`,
        };
      }
      try {
        return { ...base, value: null, unavailable: null, rows: await rows() };
      } catch (error) {
        return { ...base, value: null, unavailable: error instanceof Error ? error.message : 'Could not be read.' };
      }
    }

    if (base.kind === 'checklist') {
      const steps = widget.steps ? provider?.checklists?.[widget.steps] : undefined;
      if (!steps) {
        return {
          ...base,
          value: null,
          unavailable: `The ${moduleId} module declares this checklist but supplies no "${widget.steps}" steps.`,
        };
      }
      try {
        return { ...base, value: null, unavailable: null, steps: await steps() };
      } catch (error) {
        // Same rule as a metric: one failing card must not take the home down.
        return {
          ...base,
          value: null,
          unavailable: error instanceof Error ? error.message : 'Could not be calculated.',
        };
      }
    }

    const metric = widget.metric ? provider?.metrics[widget.metric] : undefined;
    if (!metric) {
      return {
        ...base,
        value: null,
        unavailable: widget.metric
          ? `The ${moduleId} module declares this widget but supplies no "${widget.metric}" metric.`
          : 'This widget declares no metric.',
      };
    }

    try {
      return { ...base, value: await metric(), unavailable: null };
    } catch (error) {
      // One failing metric must not take the dashboard down. A card that says
      // it could not load is honest; a blank page because stock counting threw
      // makes the whole admin look broken.
      return {
        ...base,
        value: null,
        unavailable: error instanceof Error ? error.message : 'Could not be calculated.',
      };
    }
  }
}

function positionOf(
  declared: readonly { item: DashboardWidgetDeclaration }[],
  widget: ResolvedWidget,
): number {
  const found = declared.find((entry) => entry.item.id === widget.id);
  return found?.item.position ?? 500;
}
