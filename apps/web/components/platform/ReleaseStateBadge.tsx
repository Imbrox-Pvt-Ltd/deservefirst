'use client';

/**
 * Web · components/platform/ReleaseStateBadge.tsx
 * A module's release state, in the same three words everywhere it appears.
 * Layer: web.
 */

import { Badge, useTranslate, type BadgeTone } from '@deservefirst/ui';

import type { ModuleReleaseState } from '../../lib/types';

const TONES: Record<ModuleReleaseState, BadgeTone> = {
  off: 'critical',
  selected: 'warning',
  public: 'success',
};

export function ReleaseStateBadge({ state }: { readonly state: ModuleReleaseState }) {
  const t = useTranslate();
  return <Badge tone={TONES[state]}>{t(`platform.modules.state.${state}`)}</Badge>;
}
