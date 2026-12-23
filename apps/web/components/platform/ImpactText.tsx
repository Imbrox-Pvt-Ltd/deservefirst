'use client';

/**
 * Web · components/platform/ImpactText.tsx
 * What saving will do, in sentences, before it is done.
 *
 * Shown on the page while the change is being made and again in the
 * confirmation, from one component, so the two can never disagree.
 * Layer: web.
 */

import { BlockStack, Text, useTranslate } from '@deservefirst/ui';

import type { AffectedStores, ReleaseImpact } from '../../lib/module-release';

/** Enough names to recognise the change; past this a sentence stops being read. */
const NAMED = 10;

function useStoreSentence() {
  const t = useTranslate();
  return (prefix: string, affected: AffectedStores): string => {
    if (affected.kind === 'none' || affected.kind === 'all') return t(`${prefix}.${affected.kind}`);
    const names = affected.stores
      .slice(0, NAMED)
      .map((store) => store.name)
      .join(', ');
    const key = `${prefix}.${affected.kind}`;
    // Nothing loaded to name: say it is the list, never an empty sentence.
    if (names === '') return t(`${key}.unlisted`);
    // A partly loaded list cannot be counted, so it is not given a number.
    if (affected.more) return t(`${key}.more`, { names });
    const rest = affected.stores.length - NAMED;
    return rest > 0 ? t(`${key}.count`, { names, count: rest }) : t(key, { names });
  };
}

export function ImpactText({
  impact,
  dependents,
}: {
  readonly impact: ReleaseImpact;
  /** Names of the modules that depend on this one. */
  readonly dependents: readonly string[];
}) {
  const t = useTranslate();
  const sentence = useStoreSentence();

  return (
    <BlockStack gap="200">
      <Text as="p">{sentence('platform.impact.losing', impact.losing)}</Text>
      {impact.gaining.kind === 'none' ? null : (
        <Text as="p">{sentence('platform.impact.gaining', impact.gaining)}</Text>
      )}
      {impact.losing.kind === 'none' ? null : (
        <Text as="p">
          {dependents.length > 0
            ? t('platform.impact.dependents', { names: dependents.join(', ') })
            : t('platform.impact.dependents.none')}
        </Text>
      )}
    </BlockStack>
  );
}
