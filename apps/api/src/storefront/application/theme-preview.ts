/**
 * Storefront · application/theme-preview.ts
 * What a page becomes when it is a preview of a theme nobody else can see.
 *
 * The page is rendered by the same code as the live one. Only the theme it is
 * given differs, so a preview cannot look right while the site would be wrong.
 * Layer: application.
 */

import type { ReferenceLimit } from '@deservefirst/contracts';

import type { ThemeProblem, ThemeSource } from '../domain';

export interface ThemePreview {
  readonly themeId: string;
  readonly token: string;
  readonly theme: ThemeSource & { manifest(): Promise<ReadonlySet<string>> };
  readonly versionRef: string;
  /** The alternate template to use, whatever the record itself chose. */
  readonly suffix: string | null;
  /** True inside the editor: unsaved edits show and a click selects a section. */
  readonly designMode: boolean;
}

/** The query a link inside the preview must keep, or the next page is the live site. */
export function previewQuery(preview: ThemePreview): Readonly<Record<string, string>> {
  return {
    preview_theme_id: preview.themeId,
    preview_token: preview.token,
    ...(preview.designMode ? { design_mode: '1' } : {}),
  };
}

/** A same-site redirect, still inside the preview. */
export function keepInPreview(location: string, preview: ThemePreview): string {
  if (!location.startsWith('/') || location.startsWith('//')) return location;
  const url = new URL(location, 'http://preview.invalid');
  for (const [name, value] of Object.entries(previewQuery(preview))) url.searchParams.set(name, value);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * The script a previewed page carries.
 *
 * Links keep the preview. Inside the editor it also reports which section or
 * block was clicked, scrolls to the one the editor selects, and refuses to
 * send forms: a merchant arranging a contact page is not writing to themselves.
 */
export function previewScript(input: {
  readonly preview: ThemePreview;
  readonly nonce: string | null;
  readonly sectionIdPrefix: string;
  /** The limits this page ran into, which the editor names. */
  readonly referencesCut?: readonly ReferenceLimit[];
  /** What could not be shown, in the order the page marks the places. */
  readonly problems?: readonly ThemeProblem[];
}): string {
  const settings = JSON.stringify({
    query: previewQuery(input.preview),
    design: input.preview.designMode,
    prefix: input.sectionIdPrefix,
    cut: input.referencesCut ?? [],
    problems: input.problems ?? [],
  }).replace(/</g, '\\u003c');

  return `<script${input.nonce ? ` nonce="${input.nonce}"` : ''} data-theme-preview>(${browserSide.toString()})(${settings});</script>`;
}

/** Puts the script last, so everything it looks for exists. */
export function withPreviewScript(html: string, script: string): string {
  const at = html.lastIndexOf('</body>');
  return at === -1 ? html + script : html.slice(0, at) + script + html.slice(at);
}

/* Runs in the visitor's browser, never here: `toString()` above ships its text. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const window: any;
declare const document: any;
declare const location: any;
declare const sessionStorage: any;

function browserSide(settings: {
  query: Record<string, string>;
  design: boolean;
  prefix: string;
  cut: readonly string[];
  problems: readonly unknown[];
}): void {
  const keep = (link: any): void => {
    if (link.origin !== location.origin) return;
    const url = new URL(link.href);
    Object.keys(settings.query).forEach((name) => {
      url.searchParams.set(name, settings.query[name] as string);
    });
    link.href = url.href;
  };

  const sectionOf = (element: any): any =>
    settings.prefix === '' ? null : element?.closest(`[id^="${settings.prefix}"]`);

  document.addEventListener(
    'click',
    (event: any) => {
      const link = event.target.closest('a[href]');
      if (link) keep(link);
      if (!settings.design) return;
      const section = sectionOf(event.target);
      if (!section) return;
      window.parent.postMessage(
        {
          source: 'theme-preview',
          type: 'select',
          sectionId: section.id.slice(settings.prefix.length),
          blockId: event.target.closest('[data-block-id]')?.dataset.blockId ?? null,
        },
        '*',
      );
    },
    true,
  );

  if (!settings.design) return;

  document.addEventListener('submit', (event: any) => event.preventDefault(), true);

  const mark = document.createElement('div');
  mark.setAttribute('aria-hidden', 'true');
  mark.style.cssText =
    'position:absolute;z-index:2147483647;pointer-events:none;border:2px solid #0b6bcb;display:none';
  document.body.append(mark);

  const tell = (): void =>
    window.parent.postMessage(
      { source: 'theme-preview', type: 'ready', path: location.pathname, referencesCut: settings.cut, problems: settings.problems },
      '*',
    );

  window.addEventListener('message', (event: any) => {
    if (event.source !== window.parent || event.data?.source !== 'theme-editor') return;
    // A quick page is ready before the editor listens, so the editor asks again.
    if (event.data.type === 'ask') return tell();
    if (Array.isArray(event.data.notices)) {
      document.querySelectorAll('[data-theme-problem]').forEach((place: any) => {
        const words = event.data.notices[Number(place.dataset.themeProblem)];
        if (typeof words === 'string') place.textContent = words;
      });
      return;
    }
    const section = document.getElementById(settings.prefix + event.data.sectionId);
    const target = event.data.blockId
      ? (section?.querySelector(`[data-block-id="${CSS_escape(event.data.blockId)}"]`) ?? section)
      : section;
    if (!target) {
      mark.style.display = 'none';
      return;
    }
    const box = target.getBoundingClientRect();
    mark.style.display = 'block';
    mark.style.top = `${box.top + window.scrollY}px`;
    mark.style.left = `${box.left + window.scrollX}px`;
    mark.style.width = `${box.width}px`;
    mark.style.height = `${box.height}px`;
    if (box.top < 0 || box.bottom > window.innerHeight) {
      window.scrollTo({ top: box.top + window.scrollY - 40, behavior: 'smooth' });
    }
  });

  function CSS_escape(value: string): string {
    return window.CSS.escape(value);
  }

  // The frame reloads after each edit. Without this it would jump to the top.
  const place = `theme-preview:${location.pathname}`;
  const before = sessionStorage.getItem(place);
  if (before) window.scrollTo(0, Number(before));
  window.addEventListener('pagehide', () => sessionStorage.setItem(place, String(window.scrollY)));
  tell();
}
