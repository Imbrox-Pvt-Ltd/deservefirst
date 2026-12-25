/**
 * Auth · api/business-entity.controller.ts
 * Correcting a company the organization trades as.
 *
 * The same right as adding one, and never another organization's: the id in the
 * address is looked for among this organization's own. The tax number goes in
 * and never comes out; every answer says only whether there is one.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import { IdentityRuleError, assertBusinessEntityValid, type BusinessEntityPatch } from '../domain/identity';

/** As much of an organization as this needs. The answer is the whole of it. */
interface Trading {
  readonly entities: readonly { readonly id: string; readonly name: string; readonly countryCode: string }[];
}

export interface BusinessEntityServices {
  profile(organizationId: string): Promise<Trading | null>;
  updateEntity(organizationId: string, entityId: string, patch: BusinessEntityPatch): Promise<boolean>;
}

const LONGEST = 255;
const EDITABLE = ['name', 'countryCode', 'companyType', 'taxRegistrationId'];

const notFound = () =>
  Object.assign(new Error('No such business entity.'), { status: 404, code: 'not_found' });

export function businessEntityController(services: BusinessEntityServices): ModuleController {
  return controller('auth', [
    {
      /** Only what is sent changes. */
      method: 'PATCH',
      path: '/organization/entities/:entityId',
      permission: 'organization.entities.manage',
      handle: async (request: RouteRequest) => {
        const { body, params } = request;
        const organizationId = request.context.organizationId;
        const entityId = params.entityId as string;
        const stray = Object.keys(body).find((key) => !EDITABLE.includes(key));
        if (stray !== undefined) throw new IdentityRuleError(stray.slice(0, 80), 'is not something this can save');

        const now = organizationId
          ? (await services.profile(organizationId))?.entities.find(({ id }) => id === entityId)
          : undefined;
        if (!organizationId || !now) throw notFound();

        const said = (key: string): string | undefined =>
          body[key] === undefined ? undefined : body[key] === null ? '' : String(body[key]).trim();
        const optional = (key: 'companyType' | 'taxRegistrationId') => {
          const value = said(key);
          if (value !== undefined && value.length > LONGEST) {
            throw new IdentityRuleError(key, 'is too long for the field it is stored in');
          }
          return value === undefined ? {} : { [key]: value === '' ? null : value };
        };
        const name = said('name');
        const countryCode = said('countryCode')?.toUpperCase();
        assertBusinessEntityValid({ name: name ?? now.name, countryCode: countryCode ?? now.countryCode });

        const changed = await services.updateEntity(organizationId, entityId, {
          ...(name === undefined ? {} : { name }),
          ...(countryCode === undefined ? {} : { countryCode }),
          ...optional('companyType'),
          ...optional('taxRegistrationId'),
        });
        if (!changed) throw notFound();
        return services.profile(organizationId);
      },
    },
  ]);
}
