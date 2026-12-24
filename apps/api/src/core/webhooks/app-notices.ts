/**
 * Core · webhooks/app-notices.ts
 * Which of a store's events an installed app may be told about.
 *
 * An app hears of its own installs and of whatever it asked for, as long as
 * the merchant lets it read the thing the event is about. That is asked when
 * it subscribes, when something happens and again before each attempt: a
 * merchant who takes a scope back means now. Notices go to the address the
 * partner registered and nowhere else, so a leaked token cannot turn them.
 * Layer: core.
 */

import { randomUUID } from 'node:crypto';

import type { EventDeclaration, StoreId } from '@deservefirst/contracts';

import type { Allowed, GivesAccess } from '../lasting-access';
import type { Query } from '../query';
import { WebhookError, type WebhookSubscription } from './webhook';

/** An app that is installed and running on a store. */
export interface HearingApp {
  readonly url: string | null;
  readonly secret: string | null;
  readonly permissions: readonly string[];
}

export interface AppNoticePorts {
  readonly events: () => readonly { readonly moduleId: string; readonly item: EventDeclaration }[];
  /** Null once it is removed or stopped. */
  readonly app: (appId: string, storeId: StoreId) => Promise<HearingApp | null>;
  readonly access: Pick<GivesAccess, 'give'>;
  readonly subscriptions: {
    forApp(storeId: StoreId, appId: string, tx?: Query): Promise<readonly WebhookSubscription[]>;
    insert(allowed: Allowed, storeId: StoreId, subscription: WebhookSubscription): Promise<void>;
    remove(id: string): Promise<unknown>;
  };
}

export interface AppNotice {
  readonly eventType: string;
  readonly label: string;
  readonly description: string;
  /** Whether this app asked for it. */
  readonly subscribed: boolean;
}

export class AppNotices {
  constructor(private readonly ports: AppNoticePorts) {}

  /** What an app must be able to read to hear of this, or null when it is not offered to apps. */
  private permissionFor(eventType: string): string | null {
    const found = this.ports.events().find(({ item }) => item.type === eventType && item.direction === 'emits');
    return found?.item.permission ?? null;
  }

  async mayHear(storeId: StoreId, appId: string, eventType: string): Promise<boolean> {
    const permission = this.permissionFor(eventType);
    if (permission === null) return false;
    return (await this.ports.app(appId, storeId))?.permissions.includes(permission) ?? false;
  }

  /** Whether losing a permission silences this event. The app's own installs never fall silent. */
  isGuarded(eventType: string): boolean {
    return this.permissionFor(eventType) !== null;
  }

  async offered(storeId: StoreId, appId: string): Promise<readonly AppNotice[]> {
    const app = await this.ports.app(appId, storeId);
    const asked = new Set((await this.ports.subscriptions.forApp(storeId, appId)).map(({ eventType }) => eventType));
    return this.ports
      .events()
      .filter(({ item }) => item.direction === 'emits' && item.permission && app?.permissions.includes(item.permission))
      .map(({ item }) => ({
        eventType: item.type,
        label: item.label,
        description: item.description,
        subscribed: asked.has(item.type),
      }));
  }

  /** Asking twice changes nothing. */
  async subscribe(storeId: StoreId, appId: string, eventType: string): Promise<void> {
    if (!(await this.mayHear(storeId, appId, eventType))) {
      throw new WebhookError('eventType', 'is not an event this app may be told about');
    }
    const app = await this.ports.app(appId, storeId);
    if (!app?.url || !app.secret) {
      throw new WebhookError('url', 'the app has no address for notices — set its webhook URL first');
    }
    const { url, secret } = app;
    // Lasting access: refused when the app or its token ended a moment ago.
    await this.ports.access.give({ storeId }, async (allowed) => {
      const existing = await this.ports.subscriptions.forApp(storeId, appId, allowed.tx);
      if (existing.some((one) => one.eventType === eventType)) return;
      await this.ports.subscriptions.insert(allowed, storeId, {
        id: randomUUID(),
        appId,
        eventType,
        url,
        secret,
        status: 'active',
        consecutiveFailures: 0,
        disabledReason: null,
        version: 1,
      });
    });
  }

  /** Its own installs are not something an app can stop hearing about. */
  async unsubscribe(storeId: StoreId, appId: string, eventType: string): Promise<void> {
    if (!this.isGuarded(eventType)) throw new WebhookError('eventType', 'is not a notice an app can stop');
    const own = await this.ports.subscriptions.forApp(storeId, appId);
    for (const one of own) if (one.eventType === eventType) await this.ports.subscriptions.remove(one.id);
  }
}
