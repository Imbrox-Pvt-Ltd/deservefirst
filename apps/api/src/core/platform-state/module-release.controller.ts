/**
 * Core · platform-state/module-release.controller.ts
 * The operator's module endpoints, without the transport.
 *
 * Parsing a body and shaping an answer, and nothing else: the transport guards
 * the route and wraps what comes back, the service decides. It is here rather
 * than in the transport so that file gains registrations and not logic.
 * Layer: core/http.
 */

import type { Connection } from '@deservefirst/contracts';

import type { ModuleRegistry } from '../module-registry/registry';
import { ModuleStateError, isReleaseState, type ReleaseState } from './module-release';
import type {
  ModuleRelease,
  ModuleStateService,
  ReleaseHistoryEntry,
  ReleasedStore,
} from './module-state.service';

export type ModuleReleaseDto = ModuleRelease & {
  readonly label: string;
  readonly description: string;
};

type Body = Readonly<Record<string, unknown>>;

export class ModuleReleaseController {
  constructor(
    private readonly moduleState: ModuleStateService,
    private readonly registry: ModuleRegistry,
  ) {}

  /**
   * The manifest's words, joined on. The service answers in module ids because
   * that is what it reasons about; an operator deciding whether to turn
   * something off for every store needs the name a human wrote.
   */
  async list(): Promise<readonly ModuleReleaseDto[]> {
    return (await this.moduleState.platformOverview()).map((release) => {
      const manifest = this.registry.get(release.moduleId)?.manifest;
      return {
        ...release,
        label: manifest?.label ?? release.moduleId,
        description: manifest?.description ?? '',
      };
    });
  }

  async release(moduleId: string, body: Body, actorId: string | null) {
    const version = await this.moduleState.setReleaseState(moduleId, requestedState(body), {
      reason: typeof body.reason === 'string' ? body.reason : null,
      actorId,
      expectedVersion: expectedVersion(body),
    });
    // The version THIS change made, even if another landed before the list was
    // read: handing out the later one would let the caller overwrite it unseen.
    return (await this.list()).map((entry) =>
      entry.moduleId === moduleId ? { ...entry, version } : entry,
    );
  }

  stores(moduleId: string, query: URLSearchParams): Promise<Connection<ReleasedStore>> {
    return this.moduleState.releasedStores(moduleId, {
      query: query.get('query') ?? '',
      ...pageAsked(query),
    });
  }

  history(moduleId: string, query: URLSearchParams): Promise<Connection<ReleaseHistoryEntry>> {
    return this.moduleState.history(moduleId, pageAsked(query));
  }

  async changeStores(moduleId: string, body: Body, actorId: string | null) {
    const result = await this.moduleState.changeReleasedStores(
      moduleId,
      { add: storeIds(body.add, 'add'), remove: storeIds(body.remove, 'remove') },
      {
        reason: typeof body.reason === 'string' ? body.reason : null,
        actorId,
        expectedVersion: expectedVersion(body),
      },
    );
    return { moduleId, ...result };
  }
}

/**
 * The state a body asks for. `enabled` is the older spelling, and keeps the
 * meaning it had: anything but `true` is off.
 */
function requestedState(body: Body): ReleaseState {
  if (isReleaseState(body.releaseState)) return body.releaseState;
  if (body.releaseState === undefined && 'enabled' in body) {
    return body.enabled === true ? 'public' : 'off';
  }
  throw new ModuleStateError(
    'releaseState must be off, selected or public.',
    'module.release.stateInvalid',
    undefined,
    'releaseState',
  );
}

/** Absent means "whatever is there". Anything else must be a version we gave out. */
function expectedVersion(body: Body): number | undefined {
  const value = body.expectedVersion;
  if (value === undefined) return undefined;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  throw new ModuleStateError(
    'expectedVersion must be a whole number, zero or more.',
    'module.release.versionInvalid',
    undefined,
    'expectedVersion',
  );
}

function pageAsked(query: URLSearchParams): { after: string | null; limit?: number } {
  const limit = Number.parseInt(query.get('limit') ?? '', 10);
  return { after: query.get('after'), ...(Number.isNaN(limit) ? {} : { limit }) };
}

function storeIds(value: unknown, field: string): readonly string[] {
  if (value === undefined) return [];
  if (Array.isArray(value) && value.every((id) => typeof id === 'string' && id !== '')) {
    return value as string[];
  }
  throw new ModuleStateError(
    `"${field}" must be a list of store ids.`,
    'module.release.storeListInvalid',
    { limit: 500 },
    field,
  );
}
