/**
 * Apps · application/version-service.ts
 * Drafting and releasing a version of an app.
 * Layer: application.
 */

import { randomUUID } from 'node:crypto';

import {
  AppRuleError,
  assertAppUrlValid,
  assertAppValid,
  assertPublishable,
  scopesAwaitingApproval,
  type App,
} from '../domain/app';
import {
  assertEditable,
  assertReleasable,
  currentVersion,
  type AppVersion,
} from '../domain/version';
import type { SqlAppRepository } from '../infrastructure/app.repository';
import { AppNotFoundError } from './app-service';

/** The webhook payload shape a new draft starts on: whatever is current. */
export const DEFAULT_WEBHOOK_API_VERSION = '2026-01';

/** The payload shapes there are to choose from. */
export const WEBHOOK_API_VERSIONS: readonly string[] = [DEFAULT_WEBHOOK_API_VERSION];

const NAME_MAX = 100;

/**
 * Drafts since the last release. Counted from there because nothing removes a
 * draft, and a build server makes one for each build: a release clears the way.
 */
export const UNRELEASED_MAX = 100;

export interface VersionInput {
  readonly appName?: string;
  readonly name?: string;
  readonly message?: string | null;
  readonly scopes?: readonly string[];
  readonly redirectUris?: readonly string[];
  readonly appUrl?: string | null;
  readonly webhookApiVersion?: string;
}

export interface VersionPorts {
  readonly scope: (key: string) => { readonly restricted: boolean } | undefined;
  readonly approvedScopesFor: (appId: string) => Promise<readonly string[]>;
}

export class AppVersionService {
  constructor(
    private readonly apps: SqlAppRepository,
    private readonly ports: VersionPorts,
  ) {}

  async list(appId: string, partnerId: string): Promise<readonly AppVersion[]> {
    await this.assertOwned(appId, partnerId);
    return this.apps.versionsFor(appId);
  }

  /** One version, of this app and of this partner, or "not found". */
  async one(appId: string, versionId: string, partnerId: string): Promise<AppVersion> {
    const version = (await this.list(appId, partnerId)).find(({ id }) => id === versionId);
    if (!version) throw new AppNotFoundError();
    return version;
  }

  private async assertOwned(appId: string, partnerId: string) {
    const app = await this.apps.findApp(appId);
    // Same answer for "not yours" and "does not exist", so a partner cannot
    // enumerate other people's app ids by asking for their versions.
    if (!app || app.partnerId !== partnerId) {
      throw new AppRuleError('appId', 'is not an app you own');
    }
    return app;
  }

  /** What somebody typed, refused while they can still correct it. */
  private assertInput(app: App, version: AppVersion): void {
    // The app as this version would make it: one rule for its name and addresses.
    assertAppValid({ ...app, name: version.appName ?? app.name, redirectUris: version.redirectUris });
    assertAppUrlValid(version.appUrl);
    if (version.name.length > NAME_MAX) {
      throw new AppRuleError('versionName', 'is too long', 'app.error.tooLong');
    }
    const unknown = version.scopes.filter((key) => !this.ports.scope(key));
    if (unknown.length > 0) {
      throw new AppRuleError('scopes', `unknown scope: ${unknown.join(', ')}`, 'app.error.unknownScope', {
        scopes: unknown.join(', '),
      });
    }
    if (!WEBHOOK_API_VERSIONS.includes(version.webhookApiVersion)) {
      throw new AppRuleError('webhookApiVersion', 'is not a version there is', 'app.error.webhookVersion');
    }
  }

  /**
   * A new draft, pre-filled from the last release.
   *
   * Starting from the current version rather than blank is the difference
   * between "change one URL" and "retype everything and hope you did not drop a
   * scope by omission" — and a dropped scope is an install that breaks.
   */
  async draft(
    appId: string,
    partnerId: string,
    input: VersionInput,
    /** Null when a build server made it. */
    by: string | null = null,
  ): Promise<AppVersion> {
    const app = await this.assertOwned(appId, partnerId);
    const versions = await this.apps.versionsFor(appId);
    const previous = currentVersion(versions);

    const version = apply(
      {
        id: randomUUID(),
        appId,
        name: `${app.handle}-${versions.length + 1}`,
        message: null,
        status: 'draft',
        scopes: previous ? [...previous.scopes] : [...app.requestedScopes],
        redirectUris: previous ? [...previous.redirectUris] : [...app.redirectUris],
        appUrl: previous ? previous.appUrl : app.appUrl,
        webhookApiVersion: previous ? previous.webhookApiVersion : DEFAULT_WEBHOOK_API_VERSION,
        createdAt: new Date(),
        releasedAt: null,
        appName: app.name,
        createdBy: by,
        releasedBy: null,
      },
      input,
    );
    this.assertInput(app, version);

    if (!(await this.apps.insertVersion(version, UNRELEASED_MAX))) {
      throw new AppRuleError('versionId', `at most ${UNRELEASED_MAX} versions wait for a release`, 'app.error.versionsMany', {
        max: String(UNRELEASED_MAX),
      });
    }
    return version;
  }

  async update(versionId: string, partnerId: string, patch: VersionInput): Promise<AppVersion> {
    const version = await this.apps.findVersion(versionId);
    if (!version) throw new AppRuleError('versionId', 'is not a version of an app you own');
    const app = await this.assertOwned(version.appId, partnerId);

    // A released version never changes — merchants consented to this exact list.
    assertEditable(version);

    const next = apply(version, patch);
    this.assertInput(app, next);

    if (!(await this.apps.saveUnreleased(next))) assertEditable({ ...version, status: 'released' });
    return next;
  }

  /**
   * Releases it. From here it is what merchants install, and it is frozen.
   *
   * The app takes the version's name, addresses and any scope it did not ask
   * for before. On a published app a restricted scope waits for the platform's
   * approval first, exactly as it does when an app is published. One the app
   * still waits for, and this version does without, is no longer asked for.
   *
   * Existing installs are NOT moved. They stay on the version they consented
   * to until the merchant is asked again — which is the entire reason versions
   * exist, and the thing that would be undone by a well-meaning migration here.
   */
  async release(versionId: string, partnerId: string, by: string | null = null): Promise<AppVersion> {
    const version = await this.apps.findVersion(versionId);
    if (!version) throw new AppRuleError('versionId', 'is not a version of an app you own');
    const app = await this.assertOwned(version.appId, partnerId);
    this.assertInput(app, version);

    const waiting = app.status === 'published'
      ? scopesAwaitingApproval(app.requestedScopes, this.isRestricted, await this.ports.approvedScopesFor(app.id))
      : [];
    const next: App = {
      ...app,
      name: version.appName ?? app.name,
      appUrl: version.appUrl,
      redirectUris: version.redirectUris,
      requestedScopes: [...new Set([
        ...app.requestedScopes.filter((scope) => !waiting.includes(scope)), ...version.scopes,
      ])],
    };
    assertReleasable(version, next.requestedScopes);
    if (app.status === 'published') await this.assertApproved(app, next, version);

    const released: AppVersion = { ...version, status: 'released', releasedAt: new Date(), releasedBy: by };
    const outcome = await this.apps.release(next, released);
    if (outcome === 'version') assertReleasable(released, next.requestedScopes);
    if (outcome === 'app') {
      throw new AppRuleError('version', 'this app changed since you loaded it — reload and retry', 'app.error.changed');
    }
    return released;
  }

  private readonly isRestricted = (key: string): boolean => this.ports.scope(key)?.restricted === true;

  /**
   * A refused scope is put before the reviewers by being asked for. Merchants
   * are offered the released version, so asking opens nothing; an app that has
   * never released one offers its own list, and there it is not written down.
   */
  private async assertApproved(app: App, next: App, version: AppVersion): Promise<void> {
    try {
      assertPublishable(next, this.isRestricted, await this.ports.approvedScopesFor(app.id), version);
    } catch (error) {
      if (currentVersion(await this.apps.versionsFor(app.id))) {
        await this.apps.updateApp({ ...app, requestedScopes: next.requestedScopes });
      }
      throw error;
    }
  }
}

/** What was sent, over what there was. An empty name keeps the one it had. */
function apply(version: AppVersion, input: VersionInput): AppVersion {
  const list = (given: readonly string[] | undefined, kept: readonly string[]) =>
    given ? [...new Set(given.map((entry) => entry.trim()).filter(Boolean))] : kept;
  return {
    ...version,
    name: input.name?.trim() || version.name,
    appName: input.appName === undefined ? version.appName : input.appName.trim(),
    message: input.message === undefined ? version.message : (input.message?.trim() || null),
    scopes: list(input.scopes, version.scopes),
    redirectUris: list(input.redirectUris, version.redirectUris),
    appUrl: input.appUrl === undefined ? version.appUrl : (input.appUrl?.trim() || null),
    webhookApiVersion: input.webhookApiVersion ?? version.webhookApiVersion,
  };
}
