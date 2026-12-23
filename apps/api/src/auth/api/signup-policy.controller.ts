/**
 * Auth · api/signup-policy.controller.ts
 * The operator's switch for who may create an account.
 *
 * Mounted beside the other operator routes, behind the same guard.
 * Layer: api.
 */

import { SIGNUP_POLICIES, type SignupPolicy, type SignupPolicyRecord } from '../domain/signup-policy';
import { PlatformRuleError } from '../domain/platform-tenancy';
import type { PlatformRoute } from './platform-tenancy.controller';

export function signupPolicyRoutes(policy: SignupPolicyRecord): readonly PlatformRoute[] {
  return [
    {
      method: 'GET',
      path: '/signup-policy',
      permission: 'platform.users.read',
      handle: async () => ({ data: { policy: await policy.read() } }),
    },
    {
      method: 'POST',
      path: '/signup-policy',
      permission: 'platform.users.manage',
      async handle({ body, context }) {
        if (!SIGNUP_POLICIES.includes(body.policy as SignupPolicy)) {
          throw new PlatformRuleError('platform.refusal.unknownFilter', { filter: 'policy' }, 'policy');
        }
        const chosen = body.policy as SignupPolicy;
        await policy.write({ policy: chosen, actorId: context.userId as string, at: new Date() });
        return { data: { policy: chosen } };
      },
    },
  ];
}
