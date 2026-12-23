'use client';

/**
 * Web · components/platform/ReleaseStateChooser.tsx
 * Off, selected stores, or public — one choice of three.
 *
 * Native radios in a fieldset: arrow keys move between them, the group is
 * announced by its legend, and each option's consequence is wired to it as a
 * description rather than sitting nearby. The kit has no radio, and one screen
 * needing one is not yet a reason for it to.
 * Layer: web.
 */

import { useId } from 'react';

import { BlockStack, Text, useTranslate } from '@deservefirst/ui';

import { RELEASE_STATES } from '../../lib/module-release';
import type { ModuleReleaseState } from '../../lib/types';

export function ReleaseStateChooser({
  value,
  disabled,
  onChange,
}: {
  readonly value: ModuleReleaseState;
  readonly disabled: boolean;
  readonly onChange: (state: ModuleReleaseState) => void;
}) {
  const t = useTranslate();
  const id = useId();

  return (
    <fieldset className="df-opchoice" disabled={disabled}>
      <Text as="legend" variant="headingMd">
        {t('platform.module.release')}
      </Text>
      {RELEASE_STATES.map((state) => (
        <label key={state} htmlFor={`${id}-${state}`}>
          <input
            type="radio"
            id={`${id}-${state}`}
            name={id}
            checked={value === state}
            aria-labelledby={`${id}-${state}-name`}
            aria-describedby={`${id}-${state}-help`}
            onChange={() => onChange(state)}
          />
          <BlockStack>
            <span id={`${id}-${state}-name`}>
              <Text fontWeight="medium">{t(`platform.modules.state.${state}`)}</Text>
            </span>
            <span id={`${id}-${state}-help`}>
              <Text tone="subdued" variant="bodySm">
                {t(`platform.module.release.${state}.help`)}
              </Text>
            </span>
          </BlockStack>
        </label>
      ))}
    </fieldset>
  );
}
