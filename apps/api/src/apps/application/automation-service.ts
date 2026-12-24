/**
 * Apps · application/automation-service.ts
 * Issuing and resolving CI tokens.
 * Layer: application.
 */

import { randomBytes, randomUUID } from 'node:crypto';

import { AppRuleError } from '../domain/app';
import type { GivesAccess } from '../../core/lasting-access';
import {
  assertTokenValid,
  isUsable,
  type AutomationCapability,
  type AutomationToken,
} from '../domain/automation-token';
import { digestOf, type SqlAppRepository } from '../infrastructure/app.repository';

export const AUTOMATION_PREFIX = 'dfa_';

export class AutomationService {
  constructor(
    private readonly apps: SqlAppRepository,
    private readonly access: GivesAccess,
  ) {}

  /**
   * Issues one. The secret is returned here and never again.
   *
   * Prefixed so a leaked token is greppable in a CI log and recognisable to a
   * secret scanner before anybody has to look it up.
   */
  async issue(input: {
    appId: string;
    partnerId: string;
    /** Who asks for it, from a seat at that partner. */
    issuedBy: string;
    name: string;
    capabilities: readonly AutomationCapability[];
    expiresAt?: Date | null;
  }): Promise<{ token: AutomationToken; secret: string }> {
    const app = await this.apps.findApp(input.appId);
    if (!app || app.partnerId !== input.partnerId) {
      throw new AppRuleError('appId', 'is not an app you own');
    }

    const secret = `${AUTOMATION_PREFIX}${randomBytes(32).toString('base64url')}`;
    const token: AutomationToken = {
      id: randomUUID(),
      appId: input.appId,
      partnerId: input.partnerId,
      name: input.name.trim(),
      tokenHash: digestOf(secret),
      capabilities: [...input.capabilities],
      lastUsedAt: null,
      expiresAt: input.expiresAt ?? null,
      revokedAt: null,
    };
    assertTokenValid(token);

    await this.access.give({ account: input.issuedBy, partnerId: input.partnerId }, (allowed) =>
      this.apps.insertAutomationToken(allowed, token),
    );
    return { token, secret };
  }

  async listFor(appId: string, partnerId: string): Promise<readonly AutomationToken[]> {
    const app = await this.apps.findApp(appId);
    if (!app || app.partnerId !== partnerId) {
      throw new AppRuleError('appId', 'is not an app you own');
    }
    return this.apps.automationTokensFor(appId);
  }

  async revoke(id: string, appId: string, partnerId: string): Promise<void> {
    const tokens = await this.listFor(appId, partnerId);
    if (!tokens.some((token) => token.id === id)) {
      throw new AppRuleError('tokenId', 'is not a token on this app');
    }
    await this.apps.revokeAutomationToken(id, new Date());
  }

  /**
   * Turns a presented secret back into a token, or says why not.
   *
   * Records that it was used, so a leaked token being used shows up as a token
   * being used — the only signal anybody gets before the damage.
   *
   * The reason travels because this returned a bare null and the transport
   * turned every refusal into "this automation token is not valid" — the same
   * misleading fall-through the app-token path was fixed for. A pipeline
   * failing because the token expired, because it was revoked, and because the
   * app it belongs to has been SUSPENDED are three different days' work for
   * whoever is reading the build log.
   */
  async resolve(
    secret: string,
  ): Promise<{ ok: true; token: AutomationToken } | { ok: false; reason: string | null }> {
    const token = await this.apps.findAutomationTokenByHash(digestOf(secret));
    // No reason for a token we have never seen: there is nothing true to say,
    // and inventing one tells a stranger which tokens exist.
    if (!token) return { ok: false, reason: null };

    const usable = isUsable(token, new Date());
    if (!usable.ok) return { ok: false, reason: usable.reason };

    /**
     * The app, on every call.
     *
     * A suspension is meant to stop a misbehaving app everywhere at once, and
     * this token exists to PUSH NEW CODE — the one thing a stopped app must
     * not be able to do. Without this, an operator suspended an app and its
     * build server went on releasing versions and deploying functions, which
     * are exactly the two things that decide what runs next time it is let
     * back in.
     */
    const app = await this.apps.findApp(token.appId);
    if (app && app.status === 'suspended') {
      return {
        ok: false,
        reason: app.suspendedReason
          ? `This app has been suspended: ${app.suspendedReason}`
          : 'This app has been suspended.',
      };
    }

    await this.apps.touchAutomationToken(token.id, new Date());
    return { ok: true, token };
  }

}
