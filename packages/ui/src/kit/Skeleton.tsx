'use client';

/**
 * UI · kit/Skeleton.tsx
 * The shape of a screen that is on its way.
 *
 * Shown the moment somebody goes somewhere, so a click is answered at once. It
 * appears after a short pause, or a fast screen would flash. The shapes are
 * decoration; a screen reader is told once that something is loading.
 * Layer: ui.
 */

import { useTranslate } from '../i18n/provider';

const Bar = ({ width, height = 12 }: { readonly width: number | string; readonly height?: number }) => (
  <span className="df-skeleton__bar" style={{ width, height }} />
);

/** A page inside the frame: its title row and a card with lines. */
export function SkeletonPage({ rows = 7 }: { readonly rows?: number }) {
  const t = useTranslate();
  return (
    <div className="df-page df-skeleton" role="status" aria-label={t('kit.loading')}>
      <div aria-hidden="true">
        <div className="df-skeleton__head"><Bar width={132} height={14} /><Bar width={92} height={28} /></div>
        <div className="df-page__body">
          <div className="df-skeleton__card">
            {Array.from({ length: rows }, (_, at) => (
              <div className="df-skeleton__row" key={at}>
                <Bar width={`${[38, 30, 44, 26, 34][at % 5]}%`} /><Bar width="12%" /><Bar width="14%" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
