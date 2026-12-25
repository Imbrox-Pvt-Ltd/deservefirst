'use client';

/**
 * Web · components/home/StartCards.tsx
 * The steps a store still has to take, each with its picture and its button.
 *
 * All of one size, three to a row, so none is said to matter more than another.
 * Layer: web.
 */

import { Button, StartArt, Text, useTranslate } from '@deservefirst/ui';

import type { SetupStepDto } from '../../lib/types';

export function StartCards({
  steps,
  heading,
  onOpen,
}: {
  steps: readonly SetupStepDto[];
  /** How deep the names stand: on their own at the start, under a heading later. */
  heading: 'h2' | 'h3';
  onOpen: (href: string) => void;
}) {
  const t = useTranslate();
  return (
    <ul className="df-starts">
      {steps.map((step) => (
        <li key={step.id} className="df-start">
          <div className="df-start__art"><StartArt name={step.art} /></div>
          <div className="df-start__words">
            <Text as={heading} variant="headingMd">{t(step.label)}</Text>
            {step.description ? <Text as="p" tone="subdued">{t(step.description)}</Text> : null}
          </div>
          {step.href ? (
            <div className="df-start__go">
              <Button url={step.href} onClick={() => onOpen(step.href!)}>{t(step.action ?? 'home.begin')}</Button>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
