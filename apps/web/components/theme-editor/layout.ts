/**
 * Web · components/theme-editor/layout.ts
 * How the editor's columns share the window, and how its list looks.
 *
 * Three columns when there is room for them. Below that the settings share the
 * side bar with the list, one above the other, so nothing covers the preview; on
 * a phone the preview sits under the list and the settings slide up over it.
 * Layer: web.
 */

import { useLayoutEffect, useRef } from 'react';

import { color } from '@deservefirst/ui';

export const LAYOUT = `
.theme-editor { display: grid; grid-template-columns: 300px minmax(0, 1fr) 340px; grid-template-areas: "list preview settings"; height: calc(100dvh - var(--theme-editor-top, 60px)); min-height: 320px; }
.theme-editor > * { box-sizing: border-box; min-width: 0; min-height: 0; overflow-y: auto; }
.theme-editor__list { grid-area: list; border-inline-end: 1px solid ${color('border')}; padding: 12px; background: ${color('surface')}; }
.theme-editor__preview { grid-area: preview; background: ${color('surfaceSecondary')}; padding: 8px; }
.theme-editor__settings { grid-area: settings; border-inline-start: 1px solid ${color('border')}; padding: 16px; background: ${color('surface')}; }
.theme-editor__divider, .theme-editor__close { display: none; }
.theme-editor[data-bar='false'] { grid-template-columns: minmax(0, 1fr); grid-template-areas: "preview"; }
.theme-editor[data-bar='false'] > :not(.theme-editor__preview) { display: none; }
@media (min-width: 800px) and (max-width: 1599px) {
  .theme-editor { grid-template-columns: 320px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); grid-template-areas: "list preview"; }
  .theme-editor[data-chosen='true'][data-bar='true'] { grid-template-rows: minmax(80px, 1fr) 9px minmax(120px, var(--theme-editor-split, 55%)); grid-template-areas: "list preview" "divider preview" "settings preview"; }
  .theme-editor[data-chosen='false'] .theme-editor__settings { display: none; }
  .theme-editor__settings { border: 0; border-inline-end: 1px solid ${color('border')}; padding: 12px; }
  .theme-editor[data-chosen='true'][data-bar='true'] .theme-editor__divider { display: block; grid-area: divider; overflow: hidden; border-block: 1px solid ${color('border')}; background: ${color('surfaceSecondary')}; cursor: row-resize; touch-action: none; }
  .theme-editor__divider:focus-visible { outline: 2px solid ${color('focusRing')}; outline-offset: -2px; }
  .theme-editor__divider::after { content: ''; display: block; width: 32px; height: 3px; margin: 2px auto; border-radius: 2px; background: ${color('borderStrong')}; }
  .theme-editor__settings { position: relative; }
  .theme-editor__close { display: flex; position: absolute; inset-inline-end: 8px; top: 10px; }
  .theme-editor__close + * > :first-child { padding-inline-end: 28px; }
}
@media (max-width: 799px) {
  .theme-editor { display: block; height: auto; }
  .theme-editor__list { border: 0; }
  .theme-editor__preview { height: 70vh; }
  .theme-editor__settings { position: fixed; inset-inline: 0; bottom: 0; max-height: 55vh; z-index: 20; border: 0; border-block-start: 1px solid ${color('borderStrong')}; box-shadow: 0 -8px 24px rgba(0,0,0,.12); }
  .theme-editor[data-chosen='false'] .theme-editor__settings { display: none; }
  .theme-editor__close { display: flex; justify-content: flex-end; }
}
.te-bar { display: grid; grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr); align-items: center; gap: 8px; padding: 8px; border-block-end: 1px solid ${color('border')}; background: ${color('surface')}; }
.te-bar > * { display: flex; align-items: center; gap: 4px; min-width: 0; }
.te-bar > :last-child { justify-content: flex-end; }
.te-bar__theme { flex: 0 1 auto; min-width: 0; }
.te-bar__theme .te-tool { max-width: 100%; }
.te-bar__theme .te-tool > span { min-width: 0; }
.te-status { white-space: nowrap; }
.te-status__short { display: none; }
@media (max-width: 1399px) { .te-status__long { display: none; } .te-status__short { display: inline; } }
@media (max-width: 1099px) { .te-bar { display: flex; flex-wrap: wrap; } .te-bar > * { flex-wrap: wrap; } }
.te-tool { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 32px; height: 32px; padding: 0 6px; border: 0; border-radius: 8px; background: transparent; color: ${color('text')}; font: inherit; font-weight: 500; cursor: pointer; }
.te-tool:hover { background: ${color('surfaceHover')}; }
.te-tool[aria-pressed='true'] { background: ${color('surfaceSelected')}; }
.te-tool[aria-disabled='true'] { opacity: .45; cursor: default; background: transparent; }
.te-tool--small { min-width: 26px; height: 26px; padding: 0 4px; }
.te-part { position: relative; }
.te-part[data-lifted='true'] { opacity: .5; }
.te-part__mark { position: absolute; inset-inline: 0; height: 2px; background: ${color('focusRing')}; z-index: 2; }
.te-row { position: relative; display: flex; align-items: center; min-height: 36px; border-radius: 8px; }
.te-row:hover { background: ${color('surfaceHover')}; }
.te-row[data-selected='true'] { background: ${color('surfaceSelected')}; }
.te-row__name { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 8px 4px; border: 0; background: transparent; color: ${color('text')}; font: inherit; text-align: start; cursor: pointer; }
.te-row[data-hidden='true'] .te-row__name { color: ${color('textSecondary')}; }
.te-row__tools { position: absolute; inset-inline-end: 4px; display: flex; align-items: center; opacity: 0; pointer-events: none; border-radius: 8px; background: ${color('surface')}; }
.te-row:hover .te-row__tools, .te-row:focus-within .te-row__tools, .te-row[data-selected='true'] .te-row__tools { opacity: 1; pointer-events: auto; }
.te-row__handle { cursor: grab; touch-action: none; }
.te-row__input { flex: 1; min-width: 0; margin: 4px; padding: 5px 8px; border: 1px solid ${color('borderStrong')}; border-radius: 8px; background: ${color('surface')}; color: ${color('text')}; font: inherit; }
.te-blocks { margin-inline-start: 26px; }
.te-add { color: ${color('link')}; }
.te-inline .df-choices { display: flex; flex-flow: row wrap; gap: 4px 16px; }
.te-picker { position: fixed; z-index: 40; display: flex; flex-direction: column; gap: 8px; width: 300px; max-width: calc(100vw - 16px); max-height: 380px; box-sizing: border-box; padding: 12px; border: 1px solid ${color('border')}; border-radius: 12px; background: ${color('surface')}; box-shadow: 0 8px 24px rgba(0,0,0,.16); }
.te-picker__list { overflow-y: auto; }
.te-picker__item { display: block; width: 100%; padding: 8px; border: 0; border-radius: 8px; background: transparent; color: ${color('text')}; font: inherit; text-align: start; cursor: pointer; }
.te-picker__item:hover, .te-picker__item:focus-visible { background: ${color('surfaceHover')}; }
.te-picker__item:disabled { color: ${color('textDisabled')}; cursor: default; }
@media (prefers-reduced-motion: no-preference) { .te-row__tools { transition: opacity 80ms; } }`;

/** Keeps `--theme-editor-top` at the space above the columns, whatever is there. */
export function useTopOffset() {
  const columns = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = columns.current;
    if (!element) return;
    const measure = () => {
      // Where it sits before any scrolling, whichever parent does the scrolling.
      let top = element.getBoundingClientRect().top;
      for (let at = element.parentElement; at; at = at.parentElement) top += at.scrollTop;
      element.style.setProperty('--theme-editor-top', `${Math.round(top)}px`);
    };
    measure();
    // Anything above that opens, closes or wraps changes the size of a parent.
    const observer = new ResizeObserver(measure);
    for (let at = element.parentElement; at; at = at.parentElement) observer.observe(at);
    // The bar above can grow while the window that holds both stays as it is.
    if (element.previousElementSibling) observer.observe(element.previousElementSibling);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return columns;
}
