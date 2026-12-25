'use client';

/**
 * Web · components/security/SecurityPages.tsx
 * The security pages of an organization, and what the frame around them says.
 *
 * Drawn in a store's settings and in the organization's own. The frame draws
 * the title, the way back and the button; this says what they are.
 * Layer: web.
 */

import type { Translator } from '@deservefirst/ui';

import type { SecurityPlaces, SecurityView } from '../../lib/organization-security';
import { ActivityLog } from './ActivityLog';
import { NetworkPolicies } from './NetworkPolicies';
import { NetworkPolicyForm } from './NetworkPolicyForm';
import { SecuritySettings } from './SecuritySettings';

export interface SecurityHead {
  readonly title: string;
  readonly parent?: { readonly title: string; readonly href: string };
  readonly action?: { readonly content: string; readonly url: string };
}

export function securityHead(t: Translator, view: SecurityView, places: SecurityPlaces): SecurityHead {
  const policies = { title: t('nav.settings.networkPolicies'), href: places.policies };
  switch (view.page) {
    case 'security':
      return { title: t('nav.settings.organizationSecurity') };
    case 'activity':
      return {
        title: t('orgSecurity.activity'),
        parent: { title: t('nav.settings.organizationSecurity'), href: places.security },
      };
    case 'policies':
      return { title: policies.title, action: { content: t('network.create'), url: `${places.policies}/new` } };
    case 'policy':
      return { title: view.policy?.name ?? t('network.create'), parent: policies };
  }
}

export function SecurityPages({ view, places, onGo }: {
  readonly view: SecurityView;
  readonly places: SecurityPlaces;
  onGo(href: string): void;
}) {
  switch (view.page) {
    case 'security':
      return <SecuritySettings security={view.security} places={places} onGo={onGo} />;
    case 'activity':
      return <ActivityLog first={view.activity} organizationId={places.organizationId} />;
    case 'policies':
      return <NetworkPolicies network={view.network} places={places} onGo={onGo} />;
    case 'policy':
      return (
        <NetworkPolicyForm
          // A new version is somebody else's work, or our own just saved: start from it.
          key={`${view.policy?.id ?? 'new'} ${view.policy?.version ?? 0}`}
          policy={view.policy}
          address={view.network.address}
          addressesKnown={view.network.addressesKnown}
          places={places}
        />
      );
  }
}
