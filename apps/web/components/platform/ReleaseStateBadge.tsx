'use client';

/**
 * Web · components/platform/ReleaseStateBadge.tsx
 * A module's release state, in the same words everywhere it appears.
 *
 * Off has two: an operator's decision, and a module nobody has released yet.
 * Layer: web.
 */

import { Badge, useTranslate, type BadgeTone } from '@deservefirst/ui';

import type { ModuleReleaseState } from '../../lib/types';

const TONES: Record<ModuleReleaseState, BadgeTone> = {
  off: 'critical',
  selected: 'warning',
  public: 'success',
};

export function ReleaseStateBadge({
  state,
  decided,
}: {
  readonly state: ModuleReleaseState;
  readonly decided: boolean;
}) {
  const t = useTranslate();
  // Nobody took this away, so it is not drawn like something that was.
  if (state === 'off' && !decided) {
    return <Badge tone="neutral">{t('platform.modules.state.neverReleased')}</Badge>;
  }
  return <Badge tone={TONES[state]}>{t(`platform.modules.state.${state}`)}</Badge>;
}
