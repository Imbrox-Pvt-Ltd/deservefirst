/**
 * Web · lib/visitor-settings.ts
 * Customer privacy and Customer events: what their screens are drawn from, and
 * which page an address inside them names.
 * Layer: web/lib.
 */

import { settingsPaths } from '@deservefirst/contracts';
import type { Translator } from '@deservefirst/ui';

export interface BannerDto {
  readonly on: boolean;
  readonly regions: readonly string[];
  readonly title: string | null;
  readonly text: string | null;
  readonly position: 'bottom' | 'bottom-left' | 'bottom-right';
  readonly scheme: 'light' | 'dark';
}

export interface OptOutDto {
  readonly on: boolean;
  readonly regions: readonly string[];
  readonly text: string | null;
}

export interface PrivacyDto {
  readonly banner: BannerDto;
  readonly optOut: OptOutDto;
  readonly version: number;
  /** The regions there are to choose from. */
  readonly known: readonly string[];
}

export const PURPOSES = ['preferences', 'analytics', 'marketing'] as const;
export type Purpose = (typeof PURPOSES)[number];

export interface PixelDto {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly connected: boolean;
  readonly purposes: readonly Purpose[];
  readonly sellsData: boolean;
  readonly version: number;
}

/** Null for a section that is neither, and for an address inside that is no page. */
export type VisitorPage =
  | { readonly kind: 'privacy' | 'consent-banner' | 'dns' | 'events' }
  | { readonly kind: 'pixel'; readonly id: string };

/** `dns` is "do not sell": the page for opting out of data sharing. */
export function visitorPageAt(section: string, rest: readonly string[]): VisitorPage | null {
  const [first, ...more] = rest;
  if (section === 'privacy') {
    if (first === undefined) return { kind: 'privacy' };
    return more.length === 0 && (first === 'consent-banner' || first === 'dns') ? { kind: first } : null;
  }
  if (section !== 'customer_events') return null;
  if (first === undefined) return { kind: 'events' };
  const [kind, id, ...beyond] = more;
  return first === 'pixels' && kind === 'custom' && id && beyond.length === 0 ? { kind: 'pixel', id } : null;
}

export interface VisitorSettings {
  readonly page: VisitorPage;
  readonly privacy: PrivacyDto;
  readonly pixels: readonly PixelDto[];
  /** Whether the privacy policy is written; null when this person may not know. */
  readonly policyWritten: boolean | null;
  /** A pixel is code on every page, so changing one goes with changing a theme. */
  readonly canChangePixels: boolean;
}

/** Title and way back of a page inside; null for the section itself. */
export function visitorHead(t: Translator, handle: string, { page, pixels }: VisitorSettings) {
  const privacy = { title: t('settings.section.privacy'), href: settingsPaths.privacy(handle) };
  switch (page.kind) {
    case 'consent-banner':
      return { title: t('privacy.banner.title'), parent: privacy };
    case 'dns':
      return { title: t('privacy.optOut.title'), parent: privacy };
    case 'pixel':
      return {
        title: pixels.find(({ id }) => id === page.id)?.name ?? '',
        parent: { title: t('settings.section.customer_events'), href: settingsPaths.customerEvents(handle) },
      };
    default:
      return null;
  }
}
