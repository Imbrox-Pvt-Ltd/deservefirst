/**
 * Apps · application/app-service.ts
 * Registering an app, installing it, and turning its token back into a caller.
 *
 * The OAuth half of this is short because the rules live in the domain. What is
 * left here is ordering, and the ordering is the part that has teeth: the code
 * is CLAIMED before a token is minted, the install is re-read on every request
 * rather than trusted from issue time, and an uninstall revokes before it
 * returns.
 * Layer: application.
 */

import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import type { Allowed, GivesAccess } from '../../core/lasting-access';
import {
  App,
  AppGrantError,
  AppRuleError,
  CODE_TTL_SECONDS,
  OAuthError,
  assertAppUrlValid,
  assertAppValid,
  assertChallengeValid,
  assertInstallTransition,
  assertInstallable,
  assertPublishable,
  assertVerifier,
  appCodeMayRun,
  effectiveScopes,
  needsReconsent,
  permissionsForScopes,
  redirectIsRegistered,
  rightsNotHeld,
  scopesAwaitingApproval,
  scopesToConsent,
  tokenExpiry,
  tokenIsUsable,
  tokenScopes,
  type AppInstallation,
  type AppToken,
  type TokenType,
} from '../domain/app';
import type { AppVersion } from '../domain/version';
import { digestOf, type SqlAppRepository } from '../infrastructure/app.repository';

export interface ScopeCatalogEntry {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly family: string;
  readonly feature: string;
  readonly access: 'read' | 'write';
  readonly grants: readonly string[];
  readonly restricted: boolean;
}

export interface AppServicePorts {
  readonly apps: SqlAppRepository;
  readonly access: GivesAccess;
  /** Every scope the installed modules declare, keyed for lookup. */
  readonly scopeCatalog: () => readonly ScopeCatalogEntry[];
  /**
   * What somebody may do in a store right now, with what that includes. Nothing
   * for a person who was removed or suspended.
   */
  readonly heldBy: (userId: string, storeId: StoreId) => Promise<readonly string[]>;
  /** The same list with the narrower permissions its broad ones include. */
  readonly withImplied: (permissions: readonly string[]) => readonly string[];
  /** Refuses a webhook address the platform would not deliver to. */
  readonly assertWebhookUrl: (url: string) => void;
  readonly publish: (event: { type: string; payload: Record<string, unknown> }) => Promise<void>;
  /**
   * Restricted scopes the platform has approved for one app.
   *
   * A port rather than a table read, because the approval workflow does not
   * exist yet and this is the seam it will arrive at. Returning nothing today
   * is the safe default: no restricted scope is approved, so no app asking for
   * one can be published.
   */
  readonly approvedScopesFor: (appId: string) => Promise<readonly string[]>;
  /**
   * The newest released version, or null for an app that has never released.
   *
   * Injected rather than read directly so an app with no versions still
   * installs — the ones registered before versions existed have none, and
   * refusing them would break every install made this week.
   */
  readonly currentVersion: (appId: string) => Promise<AppVersion | null>;
  /**
   * Makes sure the app's own endpoint is registered on this store.
   *
   * Done at install rather than left to the app to subscribe, because the one
   * event an app cannot afford to miss is its own uninstall — and an app that
   * forgot to subscribe is exactly the app that will keep calling with a dead
   * token until somebody investigates the 401s.
   */
  /**
   * Cancels everything this app has running on the store.
   *
   * An uninstalled app that keeps billing is the worst failure the billing
   * module has, because the merchant has no screen left on which to notice it.
   */
  readonly cancelBillingFor: (appId: string, storeId: StoreId) => Promise<number>;
  readonly ensureAppSubscription: (allowed: Allowed, input: {
    appId: string;
    storeId: StoreId;
    url: string;
    secret: string;
    eventTypes: readonly string[];
  }) => Promise<void>;
  readonly now?: () => Date;
}

/** The events an app is told about, whether or not it asked. */
export const APP_LIFECYCLE_EVENTS = ['apps.app.uninstalled', 'apps.scopes.updated'] as const;

/** Not yours, or not there: one answer, so nobody finds out which app ids exist. */
export class AppNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'not_found';
  readonly reason = 'app.error.notFound';
  constructor() {
    super('No such app.');
    this.name = 'AppNotFoundError';
  }
}

const changedMeanwhile = () =>
  new AppRuleError('version', 'this app changed since you loaded it — reload and retry', 'app.error.changed');

/** 256 bits, url-safe. Long enough that guessing is not a strategy. */
function secret(): string {
  return randomBytes(32).toString('base64url');
}

export class AppService {
  constructor(private readonly ports: AppServicePorts) {}

  private now(): Date {
    return this.ports.now?.() ?? new Date();
  }

  private scope(key: string): ScopeCatalogEntry | undefined {
    return this.ports.scopeCatalog().find((entry) => entry.key === key);
  }

  /** The consent screen's content: what each requested scope actually opens. */
  describeScopes(keys: readonly string[]): readonly ScopeCatalogEntry[] {
    return keys
      .map((key) => this.scope(key))
      .filter((entry): entry is ScopeCatalogEntry => entry !== undefined);
  }

  private readonly grantsOf = (key: string): readonly string[] => this.scope(key)?.grants ?? [];

  // --- the partner's side ----------------------------------------------------

  async register(input: {
    partnerId: string;
    name: string;
    handle: string;
    appUrl?: string | null;
    redirectUris: readonly string[];
    requestedScopes: readonly string[];
    distribution?: 'public' | 'custom';
    webhookUrl?: string | null;
  }): Promise<{ app: App; clientSecret: string; webhookSecret: string | null }> {
    const known = new Set(this.ports.scopeCatalog().map((entry) => entry.key));
    const unknown = input.requestedScopes.filter((key) => !known.has(key));
    if (unknown.length > 0) {
      // Caught at registration rather than at install, where it would surface
      // to a merchant as an app asking for something nobody can explain.
      throw new AppRuleError('requestedScopes', `unknown scope: ${unknown.join(', ')}`);
    }

    const clientSecret = secret();
    // A separate secret for a separate job. Reusing the client secret to sign
    // webhooks would mean an app cannot rotate one without breaking the other.
    const webhookSecret = input.webhookUrl ? secret() : null;

    const app: App = {
      id: randomUUID(),
      partnerId: input.partnerId,
      name: input.name.trim(),
      handle: input.handle.trim().toLowerCase(),
      status: 'draft',
      distribution: input.distribution ?? 'public',
      appUrl: input.appUrl ?? null,
      redirectUris: [...input.redirectUris],
      requestedScopes: [...input.requestedScopes],
      clientId: randomUUID(),
      clientSecretHash: digestOf(clientSecret),
      clientSecretAt: this.now(),
      // Said outright, it is chosen; left out, the screen asks.
      distributionChosenAt: input.distribution ? this.now() : null,
      webhookUrl: input.webhookUrl ?? null,
      webhookSecret,
      suspendedReason: null,
      version: 1,
    };
    assertAppValid(app);
    assertAppUrlValid(app.appUrl);
    this.assertWebhookUrl(app.webhookUrl);

    await this.ports.apps.insertApp(app);
    // Both returned exactly once. A lost client secret is replaced, never read.
    return { app, clientSecret, webhookSecret };
  }

  private assertWebhookUrl(url: string | null): void {
    if (!url) return;
    this.ports.assertWebhookUrl(url);
    const { hash, username, password } = new URL(url);
    if (hash || username || password) {
      throw new AppRuleError('webhookUrl', 'must not contain a fragment or credentials');
    }
  }

  /** The app, for whoever builds it. Somebody else's app and none at all are one answer. */
  async owned(appId: string, partnerId: string): Promise<App> {
    const app = await this.ports.apps.findApp(appId);
    if (!app || app.partnerId !== partnerId) throw new AppNotFoundError();
    return app;
  }

  /**
   * A new client secret, returned here and nowhere else. The old one stops at
   * once; stores keep the app, and the tokens it holds go on working.
   */
  async rotateSecret(appId: string, partnerId: string, version: number): Promise<{ clientSecret: string; at: Date }> {
    const app = await this.owned(appId, partnerId);
    const clientSecret = secret();
    const at = this.now();
    if (!(await this.ports.apps.replaceSecret(app.id, version, digestOf(clientSecret), at))) throw changedMeanwhile();
    await this.ports.publish({ type: 'apps.app.secret-rotated', payload: { appId: app.id } });
    return { clientSecret, at };
  }

  /** How merchants get the app. Chosen once: they were told, and links were handed out. */
  async chooseDistribution(
    appId: string,
    partnerId: string,
    input: { method: App['distribution']; version: number },
  ): Promise<App> {
    const app = await this.owned(appId, partnerId);
    if (input.method !== 'public' && input.method !== 'custom') {
      throw new AppRuleError('method', 'must be public or custom', 'app.error.distribution');
    }
    if (app.distributionChosenAt) {
      throw new AppRuleError('method', 'was chosen already', 'app.error.distributionChosen');
    }
    // The rest of the app is written with it, as it was read here.
    if (input.version !== app.version) throw changedMeanwhile();
    const next: App = {
      ...app, distribution: input.method, distributionChosenAt: this.now(), version: input.version,
    };
    if (!(await this.ports.apps.updateApp(next))) throw changedMeanwhile();
    return { ...next, version: next.version + 1 };
  }

  async appsForPartner(partnerId: string): Promise<readonly App[]> {
    return this.ports.apps.appsForPartner(partnerId);
  }

  async updateApp(
    appId: string,
    partnerId: string,
    changes: {
      name?: string;
      status?: string;
      appUrl?: string | null;
      webhookUrl?: string | null;
      redirectUris?: readonly string[];
      requestedScopes?: readonly string[];
      version: number;
    },
  ): Promise<App> {
    const current = await this.ports.apps.findApp(appId);
    // Same answer for "not yours" and "does not exist", so a partner cannot
    // enumerate other people's app ids.
    if (!current || current.partnerId !== partnerId) {
      throw new AppRuleError('appId', 'is not an app you own');
    }
    const { status } = changes;
    // An operator stops an app, and only an operator starts it again.
    if (status === 'suspended' || (status !== undefined && current.status === 'suspended')) {
      throw new AppRuleError('status', 'is for the platform to change', 'app.error.suspended');
    }
    if (status !== undefined && status !== 'draft' && status !== 'published') {
      throw new AppRuleError('status', 'must be draft or published', 'app.error.status');
    }
    // What is judged below is this state, and the write asks for the same one.
    if (changes.version !== current.version) throw changedMeanwhile();

    const next: App = {
      ...current,
      name: changes.name?.trim() ?? current.name,
      status: status ?? current.status,
      appUrl: changes.appUrl === undefined ? current.appUrl : changes.appUrl,
      webhookUrl: changes.webhookUrl === undefined ? current.webhookUrl : changes.webhookUrl,
      redirectUris: changes.redirectUris ? [...changes.redirectUris] : current.redirectUris,
      requestedScopes: changes.requestedScopes
        ? [...changes.requestedScopes]
        : current.requestedScopes,
      version: changes.version,
    };
    assertAppValid(next);
    if (changes.appUrl !== undefined) assertAppUrlValid(next.appUrl);
    if (changes.webhookUrl !== undefined) this.assertWebhookUrl(next.webhookUrl);

    if (next.status === 'published') {
      // At every change and not only at the first publish: asking for more
      // afterwards reaches the same merchants. Read after the app, so that a
      // release in between is either seen here or stops the write.
      assertPublishable(
        next, this.isRestricted, await this.ports.approvedScopesFor(next.id), await this.ports.currentVersion(next.id),
      );
    }

    // Publishing settles it: from here merchants have been told.
    const chosenAt = next.distributionChosenAt ?? (next.status === 'published' ? this.now() : null);
    if (!(await this.ports.apps.updateApp({ ...next, distributionChosenAt: chosenAt }))) throw changedMeanwhile();
    return { ...next, version: next.version + 1 };
  }

  // --- installing ------------------------------------------------------------

  private readonly isRestricted = (key: string): boolean => this.scope(key)?.restricted === true;

  /**
   * A scope that needs the platform's approval and has none is for trying an
   * app out: on the stores its partner made, and nowhere else. A store that
   * agreed to it before this was asked goes on having it, and is given no more.
   */
  private async waitingScopes(app: App, wanted: readonly string[], storeId: StoreId): Promise<readonly string[]> {
    const waiting = scopesAwaitingApproval(wanted, this.isRestricted, await this.ports.approvedScopesFor(app.id));
    return waiting.length > 0 && !(await this.ports.apps.madeByPartner(app.partnerId, storeId)) ? waiting : [];
  }

  private assertNoneWaiting(waiting: readonly string[], installation: AppInstallation | null): void {
    const has = installation?.status === 'installed' ? installation.grantedScopes : [];
    const refused = waiting.filter((scope) => !has.includes(scope));
    if (refused.length > 0) {
      throw new OAuthError(
        'invalid_scope',
        `The platform has not approved ${refused.join(', ')} for this app, so it can only be installed on its developer's own stores.`,
        'apps.error.scopeNotApproved',
        { scopes: refused.join(', ') },
      );
    }
  }

  /**
   * What to show the merchant before anything is granted.
   *
   * Returns the app and the scopes it wants, resolved to descriptions. It does
   * NOT create anything: reaching this endpoint is not consent, and an install
   * that happened because somebody opened a link would be an install nobody
   * agreed to.
   */
  async beginAuthorization(input: {
    clientId: string;
    redirectUri: string;
    scopes: readonly string[];
    storeId: StoreId;
    userId: string;
  }): Promise<{
    app: App;
    scopes: readonly ScopeCatalogEntry[];
    alreadyInstalled: boolean;
    /** Permissions this person would need themselves before they may say yes. */
    rightsMissing: readonly string[];
  }> {
    const app = await this.ports.apps.findAppByClientId(input.clientId);
    if (!app) throw new OAuthError('invalid_client', 'No app is registered with that client id.');

    assertInstallable(app);

    if (!redirectIsRegistered(app, input.redirectUri)) {
      // Never redirected back with this error — sending an error to an
      // unverified URI is the same disclosure as sending a code there.
      throw new OAuthError(
        'invalid_redirect_uri',
        'That redirect URL is not registered for this app.',
      );
    }

    const current = await this.ports.currentVersion(app.id);
    const offered = current ? current.scopes : app.requestedScopes;
    const wanted = scopesToConsent({ ...app, requestedScopes: offered }, input.scopes);
    const installation = await this.ports.apps.findInstallation(app.id, input.storeId);
    this.assertNoneWaiting(await this.waitingScopes(app, wanted, input.storeId), installation);

    return {
      app,
      scopes: this.describeScopes(wanted),
      alreadyInstalled: installation !== null && !needsReconsent(installation, wanted),
      rightsMissing: rightsNotHeld(wanted, this.grantsOf, await this.ports.heldBy(input.userId, input.storeId)),
    };
  }

  /**
   * The merchant said yes. Records the grant and issues a code.
   *
   * The install is written here, at consent, and not at token exchange: the
   * merchant's decision is the event worth recording, and an app that never
   * comes back for its token should still show up in the merchant's list as
   * something they approved.
   */
  async grantAuthorization(input: {
    clientId: string;
    redirectUri: string;
    scopes: readonly string[];
    storeId: StoreId;
    userId: string;
    tokenType: TokenType;
    state?: string | null;
    codeChallenge?: string | null;
    codeChallengeMethod?: string | null;
  }): Promise<{ code: string; redirectUri: string; state: string | null }> {
    const app = await this.ports.apps.findAppByClientId(input.clientId);
    if (!app) throw new OAuthError('invalid_client', 'No app is registered with that client id.');

    assertInstallable(app);
    if (!redirectIsRegistered(app, input.redirectUri)) {
      throw new OAuthError('invalid_redirect_uri', 'That redirect URL is not registered for this app.');
    }

    /**
     * The scopes come from the released VERSION when there is one.
     *
     * An app's own scope list is its working copy — editable, and therefore not
     * something a merchant can meaningfully consent to. The released version is
     * the thing that was reviewed and does not move.
     */
    const current = await this.ports.currentVersion(app.id);
    const offered = current ? current.scopes : app.requestedScopes;
    const granted = scopesToConsent({ ...app, requestedScopes: offered }, input.scopes);
    // Every scope and not only the new ones: a token is made for all of them.
    const [missing] = rightsNotHeld(
      granted, this.grantsOf, await this.ports.heldBy(input.userId, input.storeId),
    );
    if (missing !== undefined) throw new AppGrantError(missing);
    const waiting = await this.waitingScopes(app, granted, input.storeId);
    const at = this.now();
    const pkce = assertChallengeValid(
      input.codeChallenge ?? null,
      input.codeChallengeMethod ?? null,
    );
    const code = secret();

    // The app, the address it is told things at and its code are one answer,
    // given only while the person who gives it is still let in.
    const before = await this.ports.access.give({ storeId: input.storeId }, async (allowed) => {
      const existing = await this.ports.apps.findInstallation(app.id, input.storeId, allowed);
      this.assertNoneWaiting(waiting, existing);
      if (existing) {
        assertInstallTransition(existing.status, 'installed');
        await this.ports.apps.reinstall(
          allowed,
          {
            ...existing,
            grantedScopes: granted,
            versionId: current?.id ?? existing.versionId,
            installedAt: existing.status === 'installed' ? existing.installedAt : at,
          },
          existing.status,
        );
      } else {
        await this.ports.apps.insertInstallation(allowed, {
          id: randomUUID(),
          appId: app.id,
          storeId: input.storeId,
          status: 'installed',
          grantedScopes: granted,
          // Which release they said yes to, so "what is this merchant running"
          // is answerable without inferring it from their scope list.
          versionId: current?.id ?? null,
          installedAt: at,
          uninstalledAt: null,
        });
      }
      const again = existing?.status === 'installed';
      // An app signing in again asks the same and is given the same: nothing happened.
      const changed = !again || granted.join(' ') !== existing.grantedScopes.join(' ');
      if (changed) {
        await this.ports.apps.recordHappening(allowed, {
          appId: app.id, storeId: input.storeId, kind: again ? 'scopes-changed' : 'installed', detail: null, at,
        });
      }

      if (app.webhookUrl && app.webhookSecret) {
        await this.ports.ensureAppSubscription(allowed, {
          appId: app.id,
          storeId: input.storeId,
          url: app.webhookUrl,
          secret: app.webhookSecret,
          eventTypes: [...APP_LIFECYCLE_EVENTS],
        });
      }

      await this.ports.apps.insertCode(allowed, {
        code,
        appId: app.id,
        storeId: input.storeId,
        userId: input.userId,
        redirectUri: input.redirectUri,
        scopes: granted,
        tokenType: input.tokenType,
        state: input.state ?? null,
        codeChallenge: pkce.challenge,
        codeChallengeMethod: pkce.method,
        expiresAt: new Date(at.getTime() + CODE_TTL_SECONDS * 1000),
        usedAt: null,
      });
      return existing?.status ?? null;
    });

    await this.ports.publish({
      type: before === 'installed' ? 'apps.scopes.updated' : 'apps.app.installed',
      payload: { appId: app.id, storeId: input.storeId, scopes: granted },
    });

    // The state goes back exactly as it arrived. Normalising it — trimming,
    // re-encoding — would break the app's own comparison against what it sent.
    return { code, redirectUri: input.redirectUri, state: input.state ?? null };
  }

  /**
   * Exchanges a code for a token.
   *
   * The claim comes BEFORE the token is minted, and it is what makes the code
   * single-use: two exchanges arriving together would both pass a read-then-
   * write check, and exactly one can win the conditional UPDATE.
   */
  async exchangeCode(input: {
    clientId: string;
    clientSecret: string;
    code: string;
    redirectUri: string;
    codeVerifier?: string | null;
  }): Promise<{ accessToken: string; scopes: readonly string[]; expiresAt: Date | null }> {
    const app = await this.ports.apps.findAppByClientId(input.clientId);
    if (!app) throw new OAuthError('invalid_client', 'No app is registered with that client id.');

    const provided = Buffer.from(digestOf(input.clientSecret));
    const expected = Buffer.from(app.clientSecretHash);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new OAuthError('invalid_client', 'The client secret is wrong.');
    }

    const stored = await this.ports.apps.findCode(input.code);
    if (!stored) throw new OAuthError('invalid_grant', 'That authorization code is not valid.');

    // Bound to the app that got it AND to the URI it was issued for. Without
    // the second check, a code leaked from one app's callback could be spent by
    // another app that happens to know its own secret.
    if (stored.appId !== app.id) {
      throw new OAuthError('invalid_grant', 'That authorization code was issued to another app.');
    }
    if (stored.redirectUri !== input.redirectUri) {
      throw new OAuthError('invalid_grant', 'The redirect URL does not match the one used to authorize.');
    }
    if (stored.expiresAt.getTime() <= this.now().getTime()) {
      throw new OAuthError('invalid_grant', 'This authorization code has expired.');
    }

    // Checked BEFORE the code is claimed. A wrong verifier must leave the code
    // spendable by the real client — burning it would turn a failed attack into
    // a denial of service against the app it was aimed at.
    assertVerifier(stored, input.codeVerifier ?? null);

    // Asked again, since whoever approved may have lost a right in between.
    // Before the claim too: given it back, they need not approve a second time.
    const [missing] = rightsNotHeld(
      stored.scopes, this.grantsOf, await this.ports.heldBy(stored.userId, stored.storeId),
    );
    if (missing !== undefined) {
      throw new OAuthError(
        'invalid_grant',
        `The person who approved this app no longer has "${missing}" in this store. Ask somebody who has it to approve the app.`,
      );
    }

    const at = this.now();
    const accessToken = secret();
    // Spending the code is the proof: whoever ends an app's access marks its
    // codes used, and takes the same rows first. All of it or nothing.
    const scopes = await this.ports.access.onProof({ storeId: stored.storeId }, async (allowed) => {
      if (!(await this.ports.apps.claimCode(allowed, stored.code, at))) {
        throw new OAuthError('invalid_grant', 'This authorization code has already been used.');
      }
      const installation = await this.ports.apps.findInstallation(app.id, stored.storeId, allowed);
      if (!installation || installation.status !== 'installed') {
        throw new OAuthError('invalid_grant', 'This app is not installed on that store.');
      }
      const given = tokenScopes(stored, installation);
      await this.ports.apps.insertToken(allowed, {
        id: randomUUID(),
        appId: app.id,
        storeId: stored.storeId,
        tokenType: stored.tokenType,
        userId: stored.tokenType === 'online' ? stored.userId : null,
        tokenHash: digestOf(accessToken),
        scopes: given,
        expiresAt: tokenExpiry(stored.tokenType, at),
        revokedAt: null,
      });
      return given;
    });

    return { accessToken, scopes, expiresAt: tokenExpiry(stored.tokenType, at) };
  }

  // --- the merchant's side ---------------------------------------------------

  async installedOn(storeId: StoreId) {
    return this.ports.apps.installationsForStore(storeId);
  }

  /**
   * The apps whose code the platform may execute on this store.
   *
   * Asked by anything that RUNS a partner's bytes rather than answering a call
   * from them — Functions today, and whatever else arrives at the same seam.
   * The suspension check cannot live at the call site: this list was built from
   * installation rows alone, which know nothing about the app, so a suspended
   * app's function kept deciding merchants' quotes in every store it was
   * installed on.
   */
  async liveAppIdsOn(storeId: StoreId): Promise<readonly string[]> {
    const entries = await this.ports.apps.installationsForStore(storeId);
    return entries
      .filter((entry) => appCodeMayRun(entry.appStatus, entry.installation.status))
      .map((entry) => entry.installation.appId);
  }

  /** Where an app is told of things on a store, and what it may read there. Null once it is gone or stopped. */
  async hearingOn(appId: string, storeId: StoreId) {
    const [app, installation] = await Promise.all([
      this.ports.apps.findApp(appId),
      this.ports.apps.findInstallation(appId, storeId),
    ]);
    if (!app || !installation || !appCodeMayRun(app.status, installation.status)) return null;
    return {
      url: app.webhookUrl,
      secret: app.webhookSecret,
      permissions: permissionsForScopes(installation.grantedScopes, this.grantsOf),
    };
  }

  /**
   * Removes an app. Revokes its tokens in the same call.
   *
   * Not left to a background job or to token expiry: "uninstall" has to mean
   * the app stops working now, and anything slower makes it a lie for as long
   * as the gap lasts.
   */
  async uninstall(appId: string, storeId: StoreId): Promise<void> {
    const installation = await this.ports.apps.findInstallation(appId, storeId);
    if (!installation) throw new AppRuleError('appId', 'is not installed on this store');

    assertInstallTransition(installation.status, 'uninstalled');
    const at = this.now();

    // By its id and not as it was read: it may have been paused meanwhile.
    if (!(await this.ports.apps.endInstallation(installation, at))) {
      throw new AppRuleError('appId', 'is not installed on this store');
    }
    await this.ports.apps.revokeTokensFor(appId, storeId, at);
    // Before the event, so a subscriber reacting to the uninstall never sees a
    // removed app with a live subscription.
    await this.ports.cancelBillingFor(appId, storeId);

    /**
     * Emitted AFTER the revoke and after the row is saved.
     *
     * The subscription is deliberately left active: `attempt()` re-reads it and
     * refuses to send to one that is paused, so pausing here would guarantee
     * the uninstall notice is the one delivery that never arrives.
     */
    await this.ports.publish({
      type: 'apps.app.uninstalled',
      payload: { appId, storeId },
    });
  }

  // --- turning a token back into a caller ------------------------------------

  /**
   * Who is calling, for a bearer token.
   *
   * The installation is re-read on every request rather than trusted from issue
   * time, which is what lets an uninstall or a narrowed grant take effect on the
   * next call rather than whenever the token happened to expire.
   */
  async resolveToken(bearer: string): Promise<
    | {
        ok: true;
        tokenId: string;
        appId: string;
        storeId: StoreId;
        userId: string | null;
        scopes: readonly string[];
        permissions: readonly string[];
        /** A person's token, and that person may do nothing here any more. */
        personGone: boolean;
      }
    | { ok: false; reason: string | null }
  > {
    const token: AppToken | null = await this.ports.apps.findTokenByHash(digestOf(bearer));
    // No reason for a token we have never seen: there is nothing true to say,
    // and inventing one tells a stranger which tokens exist.
    if (!token) return { ok: false, reason: null };

    /**
     * The app is read on every call, alongside the installation.
     *
     * A suspension has to stop the app in every store at once, and the
     * installation rows know nothing about it — without this, suspending would
     * only have blocked NEW installs while every existing token kept working,
     * which is the opposite of what suspending an app is for.
     */
    const [installation, app] = await Promise.all([
      this.ports.apps.findInstallation(token.appId, token.storeId),
      this.ports.apps.findApp(token.appId),
    ]);

    const usable = tokenIsUsable(token, installation, this.now(), app);
    // The reason is passed back so the app's author is told what actually
    // happened. "Expired, revoked, or uninstalled" when the truth is "suspended
    // for exfiltrating customer data" costs them a day and tells them nothing.
    if (!usable.ok) return { ok: false, reason: usable.reason };
    if (!installation) return { ok: false, reason: null };

    const scopes = effectiveScopes(token, installation);
    const granted = this.ports.withImplied(permissionsForScopes(scopes, this.grantsOf));
    // An online token is never worth more than its person is at this moment.
    const held = token.userId === null ? null : new Set(await this.ports.heldBy(token.userId, token.storeId));
    return {
      ok: true,
      tokenId: token.id,
      appId: token.appId,
      storeId: token.storeId,
      userId: token.userId,
      scopes,
      permissions: held ? granted.filter((permission) => held.has(permission)) : granted,
      personGone: held?.size === 0,
    };
  }
}

// --- the operator's side -----------------------------------------------------

/** An operator gives an app nothing, so nobody's own rights are asked about here. */
type OperatorPorts = Omit<AppServicePorts, 'heldBy' | 'withImplied'>;

export interface ScopeReviewItem {
  readonly app: App;
  readonly requested: readonly ScopeCatalogEntry[];
  readonly decisions: readonly {
    readonly scope: string;
    readonly status: 'approved' | 'denied';
    readonly reason: string | null;
  }[];
}

/**
 * Scope review, as an operator does it.
 *
 * A separate class from `AppService` because it is a different actor's use
 * case with a different permission, and the one thing that must not happen is a
 * partner reaching an approval path by finding a method on the service they
 * already hold.
 */
export class AppReviewService {
  constructor(private readonly ports: OperatorPorts & { readonly apps: AppReviewPorts }) {}

  private now(): Date {
    return this.ports.now?.() ?? new Date();
  }

  private restrictedScopes(): readonly string[] {
    return this.ports
      .scopeCatalog()
      .filter((scope) => scope.restricted)
      .map((scope) => scope.key);
  }

  /** Apps asking for a restricted scope that nobody has answered on yet. */
  async queue(): Promise<readonly ScopeReviewItem[]> {
    const pending = await this.ports.apps.awaitingReview(this.restrictedScopes());
    return Promise.all(
      pending.map(async (app) => ({
        app,
        requested: app.requestedScopes
          .map((key) => this.ports.scopeCatalog().find((entry) => entry.key === key))
          .filter((entry): entry is ScopeCatalogEntry => entry !== undefined),
        decisions: await this.ports.apps.decisionsFor(app.id),
      })),
    );
  }

  /**
   * Records one decision about one scope.
   *
   * Only restricted scopes are reviewable. Accepting a decision about an
   * ordinary one would create a record implying it needed approval, and the
   * next reader would reasonably conclude it did.
   */
  async decide(input: {
    appId: string;
    scope: string;
    approve: boolean;
    operatorId: string;
    reason?: string | null;
  }): Promise<void> {
    const app = await this.ports.apps.findApp(input.appId);
    if (!app) throw new AppRuleError('appId', 'is not a registered app');

    if (!this.restrictedScopes().includes(input.scope)) {
      throw new AppRuleError('scope', 'is not a restricted scope and needs no approval');
    }
    if (!app.requestedScopes.includes(input.scope)) {
      throw new AppRuleError('scope', 'is not a scope this app has asked for');
    }
    if (!input.approve && !input.reason?.trim()) {
      // A denial the partner cannot act on is a denial they will re-submit.
      throw new AppRuleError('reason', 'is required when denying a scope');
    }

    await this.ports.apps.recordDecision({
      id: randomUUID(),
      appId: input.appId,
      scope: input.scope,
      status: input.approve ? 'approved' : 'denied',
      decidedBy: input.operatorId,
      reason: input.reason?.trim() || null,
      decidedAt: this.now(),
    });
  }
}

/** What review needs from storage, beyond what the app service already uses. */
export interface AppReviewPorts {
  findApp(id: string): Promise<App | null>;
  awaitingReview(restricted: readonly string[]): Promise<readonly App[]>;
  decisionsFor(appId: string): Promise<
    readonly { scope: string; status: 'approved' | 'denied'; reason: string | null }[]
  >;
  recordDecision(input: {
    id: string;
    appId: string;
    scope: string;
    status: 'approved' | 'denied';
    decidedBy: string;
    reason: string | null;
    decidedAt: Date;
  }): Promise<void>;
}

/**
 * Stops an app everywhere, or lets it start again.
   *
 * Deliberately does NOT revoke tokens. A suspension is usually temporary and
 * often a mistake being investigated; killing every token would force every
 * merchant through a reinstall to undo it. `tokenIsUsable` reads the app's
 * status on every call instead, so the stop is immediate and reversible.
 */
export class AppSuspensionService {
  constructor(private readonly ports: OperatorPorts) {}

  async setSuspended(input: {
    appId: string;
    suspend: boolean;
    reason?: string | null;
  }): Promise<App> {
    const app = await this.ports.apps.findApp(input.appId);
    if (!app) throw new AppRuleError('appId', 'is not a registered app');

    if (input.suspend && !input.reason?.trim()) {
      // The merchants who installed it will read this. "Suspended" with no
      // reason is a support ticket per merchant.
      throw new AppRuleError('reason', 'is required when suspending an app');
    }

    const next: App = {
      ...app,
      status: input.suspend ? 'suspended' : 'draft',
      suspendedReason: input.suspend ? (input.reason?.trim() ?? null) : null,
      version: app.version,
    };

    // Only what really turned: a second press on either button is not news.
    const turned = (app.status === 'suspended') !== input.suspend;
    const happened = turned
      ? { kind: input.suspend ? 'suspended' as const : 'reactivated' as const, detail: next.suspendedReason }
      : undefined;
    if (!(await this.ports.apps.updateApp(next, happened))) {
      throw new AppRuleError('version', 'this app changed since it was read — retry');
    }

    await this.ports.publish({
      type: input.suspend ? 'apps.app.suspended' : 'apps.app.unsuspended',
      payload: { appId: app.id, reason: next.suspendedReason },
    });

    return { ...next, version: next.version + 1 };
  }
}
