/**
 * Apps · api/partner-apps.controller.ts
 * One app, for the organization that builds it: what it is, how merchants get
 * it, its versions, and a new secret when the old one is lost.
 *
 * Partner-scoped: the transport proves the seat and its permission before a
 * handler runs. That the app is this organization's is asked by the services,
 * which answer "not found" for somebody else's.
 * Layer: api.
 */

import { partnerController, type PartnerModuleController } from '../../core/http/controller';
import type { AppService } from '../application/app-service';
import { WEBHOOK_API_VERSIONS, type AppVersionService } from '../application/version-service';
import type { App } from '../domain/app';
import { currentVersion, type AppVersion } from '../domain/version';

export interface PartnerAppsDeps {
  readonly apps: Pick<AppService, 'owned' | 'rotateSecret' | 'chooseDistribution'>;
  readonly versions: Pick<AppVersionService, 'list' | 'one'>;
  /** How many stores have it now. */
  readonly installsOf: (appId: string) => Promise<number>;
  readonly namesOf: (userIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;
}

/** Never the secret, nor anything made from it: only when it was made. */
const shown = (app: App) => ({
  id: app.id,
  name: app.name,
  handle: app.handle,
  status: app.status,
  suspendedReason: app.suspendedReason,
  distribution: app.distribution,
  distributionChosen: Boolean(app.distributionChosenAt),
  appUrl: app.appUrl,
  redirectUris: app.redirectUris,
  requestedScopes: app.requestedScopes,
  clientId: app.clientId,
  clientSecretAt: app.clientSecretAt?.toISOString() ?? null,
  version: app.version,
});

export function partnerAppsController(deps: PartnerAppsDeps): PartnerModuleController {
  const described = async (versions: readonly AppVersion[], currentId: string | undefined) => {
    const people = versions.flatMap(({ createdBy, releasedBy }) => [createdBy, releasedBy]);
    const names = await deps.namesOf([...new Set(people.filter((id): id is string => Boolean(id)))]);
    return versions.map((version) => ({
      id: version.id,
      name: version.name,
      message: version.message,
      status: version.status,
      current: version.id === currentId,
      appName: version.appName ?? null,
      scopes: version.scopes,
      redirectUris: version.redirectUris,
      appUrl: version.appUrl,
      webhookApiVersion: version.webhookApiVersion,
      createdAt: version.createdAt?.toISOString() ?? null,
      createdBy: names.get(version.createdBy ?? '') ?? null,
      releasedAt: version.releasedAt?.toISOString() ?? null,
      releasedBy: names.get(version.releasedBy ?? '') ?? null,
    }));
  };

  return partnerController('apps', [
    {
      method: 'GET',
      path: '/:appId',
      permission: 'partner.read',
      async handle({ params, organizationId }) {
        const app = await deps.apps.owned(params.appId as string, organizationId);
        const versions = await deps.versions.list(app.id, organizationId);
        return {
          ...shown(app),
          installs: await deps.installsOf(app.id),
          versions: await described(versions, currentVersion(versions)?.id),
          webhookApiVersions: WEBHOOK_API_VERSIONS,
        };
      },
    },
    {
      method: 'GET',
      path: '/:appId/versions/:versionId',
      permission: 'partner.read',
      async handle({ params, organizationId }) {
        const app = await deps.apps.owned(params.appId as string, organizationId);
        const version = await deps.versions.one(app.id, params.versionId as string, organizationId);
        const current = currentVersion(await deps.versions.list(app.id, organizationId));
        return (await described([version], current?.id))[0];
      },
    },
    {
      method: 'POST',
      path: '/:appId/secret',
      permission: 'partner.apps.manage',
      /** The one answer that carries it. It is kept as a digest, so this cannot be asked for again. */
      async handle({ params, organizationId, body }) {
        const { clientSecret, at } = await deps.apps.rotateSecret(
          params.appId as string, organizationId, Number(body.version ?? 0),
        );
        return { clientSecret, clientSecretAt: at.toISOString() };
      },
    },
    {
      method: 'POST',
      path: '/:appId/distribution',
      permission: 'partner.apps.manage',
      async handle({ params, organizationId, body }) {
        return shown(await deps.apps.chooseDistribution(params.appId as string, organizationId, {
          method: body.method as App['distribution'], version: Number(body.version ?? 0),
        }));
      },
    },
  ]);
}
