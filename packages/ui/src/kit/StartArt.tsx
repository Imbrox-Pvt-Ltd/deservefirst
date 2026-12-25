/**
 * UI · kit/StartArt.tsx
 * The drawings on the cards that begin a store.
 *
 * Ours, drawn here as flat shapes on a 320×160 grid. A step names its drawing,
 * and a name nobody drew gets the plain one, so a module can add a step without
 * touching this file. The colours are the illustration tokens and the brand.
 * They say nothing the words do not, so a screen reader skips them.
 * Layer: ui.
 */

import type { ReactElement, ReactNode } from 'react';

const WARM = 'var(--df-art-warm)';
const LINE = 'var(--df-art-line)';
const BRAND = 'var(--df-brand)';
const PAPER = 'var(--df-surface)';

/** A sheet of paper, the thing most of these are made of. */
function Sheet({ x, y, width, height, turn = 0, fill = PAPER, children }: {
  x: number; y: number; width: number; height: number; turn?: number; fill?: string; children?: ReactNode;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn} ${width / 2} ${height / 2})`}>
      <rect width={width} height={height} rx="10" fill={fill} stroke={LINE} strokeWidth="1.5" />
      {children}
    </g>
  );
}

/** Lines of writing, the last one shorter. */
function Lines({ x, y, width, count, gap = 11 }: { x: number; y: number; width: number; count: number; gap?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, at) => (
        <rect key={at} x={x} y={y + at * gap} width={at === count - 1 ? width * 0.6 : width} height="4.5" rx="2.25" fill={LINE} />
      ))}
    </>
  );
}

const DRAWINGS: Readonly<Record<string, ReactElement>> = {
  /** A page being written, a photograph and a finished one beside it. */
  writing: (
    <>
      <Sheet x={48} y={36} width={84} height={104} turn={-9}><Lines x={13} y={18} width={58} count={6} /></Sheet>
      <Sheet x={196} y={34} width={84} height={84} turn={8} fill={WARM}>
        <circle cx="60" cy="24" r="8" fill={PAPER} />
        <path d="M1 70 28 42l20 20 12-11 23 21v3a9 9 0 0 1-9 9H10a9 9 0 0 1-9-9Z" fill={BRAND} opacity="0.85" />
      </Sheet>
      <Sheet x={106} y={16} width={108} height={130}>
        <rect x="16" y="18" width="62" height="9" rx="4.5" fill={BRAND} />
        <Lines x={16} y={40} width={76} count={5} gap={12} />
      </Sheet>
      <g transform="rotate(38 206 112)">
        <rect x="199" y="66" width="13" height="58" fill={WARM} />
        <path d="M199 124h13l-6.5 15Z" fill={BRAND} />
        <rect x="199" y="58" width="13" height="10" rx="3" fill={LINE} />
      </g>
    </>
  ),
  /** Three layouts of the same site. */
  design: (
    <>
      <Sheet x={36} y={34} width={104} height={96} turn={-8} fill={WARM}>
        <rect x="14" y="16" width="42" height="64" rx="6" fill={PAPER} opacity="0.8" />
        <rect x="64" y="16" width="26" height="28" rx="6" fill={PAPER} opacity="0.55" />
      </Sheet>
      <Sheet x={182} y={34} width={104} height={96} turn={8} fill={BRAND}>
        <circle cx="52" cy="40" r="20" fill={PAPER} opacity="0.85" />
        <rect x="24" y="72" width="56" height="7" rx="3.5" fill={PAPER} opacity="0.7" />
      </Sheet>
      <Sheet x={92} y={20} width={136} height={118}>
        <rect x="14" y="14" width="108" height="34" rx="7" fill={WARM} opacity="0.55" />
        <rect x="14" y="60" width="30" height="42" rx="6" fill={BRAND} />
        <rect x="53" y="60" width="30" height="42" rx="6" fill={LINE} />
        <rect x="92" y="60" width="30" height="42" rx="6" fill={WARM} />
      </Sheet>
    </>
  ),
  /** A signboard over a door, still without a name. */
  name: (
    <>
      <rect x="56" y="24" width="208" height="8" rx="4" fill={LINE} />
      <path d="M104 32v26M216 32v26" stroke={LINE} strokeWidth="4" />
      <rect x="72" y="56" width="176" height="78" rx="16" fill={BRAND} />
      <rect x="82" y="66" width="156" height="58" rx="10" fill={PAPER} />
      <rect x="104" y="100" width="112" height="3" rx="1.5" fill={LINE} />
      <rect x="110" y="78" width="4" height="20" rx="2" fill={WARM} />
      <rect x="122" y="84" width="46" height="10" rx="5" fill={WARM} opacity="0.5" />
    </>
  ),
  /** Three links in an order. */
  menu: (
    <>
      <Sheet x={76} y={14} width={168} height={36}>
        <circle cx="20" cy="18" r="6" fill={BRAND} /><rect x="38" y="13" width="78" height="9" rx="4.5" fill={LINE} />
      </Sheet>
      <Sheet x={96} y={62} width={168} height={36} fill={WARM}>
        <circle cx="20" cy="18" r="6" fill={PAPER} /><rect x="38" y="13" width="54" height="9" rx="4.5" fill={PAPER} />
      </Sheet>
      <Sheet x={76} y={110} width={168} height={36}>
        <circle cx="20" cy="18" r="6" fill={BRAND} /><rect x="38" y="13" width="92" height="9" rx="4.5" fill={LINE} />
      </Sheet>
      <path d="M60 68v24m-8-16 8-8 8 8m-16 8 8 8 8-8" fill="none" stroke={BRAND} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  /** An address bar, and the world it is seen from. */
  domain: (
    <>
      <circle cx="222" cy="92" r="54" fill={WARM} opacity="0.55" />
      <path d="M168 92h108M222 38c-34 34-34 74 0 108 34-34 34-74 0-108Z" fill="none" stroke={PAPER} strokeWidth="3" />
      <Sheet x={36} y={46} width={212} height={44}>
        <circle cx="24" cy="22" r="7" fill={BRAND} />
        <rect x="42" y="17" width="88" height="10" rx="5" fill={BRAND} opacity="0.85" />
        <rect x="136" y="17" width="34" height="10" rx="5" fill={LINE} />
      </Sheet>
    </>
  ),
  /** A page about somebody. */
  page: (
    <Sheet x={88} y={14} width={144} height={132}>
      <circle cx="40" cy="40" r="20" fill={WARM} />
      <path d="M22 50a20 20 0 0 0 36 0c-4-8-32-8-36 0Z" fill={BRAND} />
      <rect x="72" y="28" width="52" height="9" rx="4.5" fill={BRAND} />
      <rect x="72" y="44" width="36" height="6" rx="3" fill={LINE} />
      <Lines x={20} y={78} width={104} count={4} />
    </Sheet>
  ),
  /** An open door. */
  open: (
    <>
      <rect x="104" y="18" width="112" height="124" rx="12" fill={WARM} opacity="0.5" />
      <rect x="118" y="32" width="84" height="110" rx="4" fill={PAPER} />
      <path d="M118 32 168 44v98h-50Z" fill={BRAND} />
      <circle cx="158" cy="94" r="4" fill={PAPER} />
      <rect x="76" y="140" width="168" height="5" rx="2.5" fill={LINE} />
    </>
  ),
  /** A parcel. */
  product: (
    <>
      <path d="m160 18 66 30v66l-66 32-66-32V48Z" fill={WARM} />
      <path d="m94 48 66 30 66-30-66-30Z" fill={PAPER} stroke={LINE} strokeWidth="1.5" />
      <path d="M160 78v68l66-32V48Z" fill={BRAND} opacity="0.85" />
    </>
  ),
  /** A card and some coins. */
  payments: (
    <>
      <Sheet x={74} y={34} width={136} height={84} turn={-7} fill={BRAND}>
        <rect x="0" y="18" width="136" height="14" fill={PAPER} opacity="0.35" />
        <rect x="16" y="54" width="46" height="8" rx="4" fill={PAPER} opacity="0.8" />
      </Sheet>
      <circle cx="222" cy="104" r="30" fill={WARM} /><circle cx="222" cy="104" r="19" fill="none" stroke={PAPER} strokeWidth="3" />
    </>
  ),
};

const PLAIN = (
  <Sheet x={98} y={24} width={124} height={112}>
    <path d="M62 38v36M44 56h36" stroke={BRAND} strokeWidth="5" strokeLinecap="round" />
  </Sheet>
);

export interface StartArtProps {
  /** Which drawing. One that does not exist is the plain one. */
  readonly name?: string;
}

export function StartArt({ name }: StartArtProps) {
  const drawn = name !== undefined && Object.hasOwn(DRAWINGS, name) ? DRAWINGS[name] : PLAIN;
  return (
    <svg className="df-startart" viewBox="0 0 320 160" aria-hidden="true" focusable="false">
      {drawn}
    </svg>
  );
}
