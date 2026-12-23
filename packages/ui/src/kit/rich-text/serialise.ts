/**
 * UI · kit/rich-text/serialise.ts
 * Between what is stored and what is edited.
 *
 * Two things differ. A video is an `<iframe>` in the store and a labelled block
 * here, because a live player swallows the clicks that would select it and
 * reloads on every undo. And the surface may hold an empty last paragraph to
 * type into, which is not content.
 *
 * Both directions run the server's own sanitiser with the server's own profile,
 * so what this emits is what the save keeps.
 * Layer: ui (DOM only, no React).
 */

import { sanitiseRichText } from '@deservefirst/contracts';

import { EMBED_ATTRIBUTE, TAIL_ATTRIBUTE, isEmptyBlock } from './dom';

export const cleanBody = (html: string): string => sanitiseRichText(html, 'staffContent').html;

/** Stored markup as nodes the surface can hold. */
export function toEditable(html: string, embedLabel: (title: string) => string): string {
  const template = document.createElement('template');
  template.innerHTML = cleanBody(html);
  for (const frame of Array.from(template.content.querySelectorAll('iframe'))) {
    const block = document.createElement('span');
    block.setAttribute(EMBED_ATTRIBUTE, frame.outerHTML);
    block.setAttribute('contenteditable', 'false');
    block.className = 'df-rte__embed';
    block.textContent = embedLabel(frame.getAttribute('title') ?? '');
    frame.replaceWith(block);
  }
  return template.innerHTML;
}

/** What the surface holds, as the markup that will be stored. */
export function fromEditable(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  for (const tail of Array.from(copy.querySelectorAll(`[${TAIL_ATTRIBUTE}]`))) {
    if (isEmptyBlock(tail)) tail.remove();
  }
  for (const embed of Array.from(copy.querySelectorAll(`[${EMBED_ATTRIBUTE}]`))) {
    const template = document.createElement('template');
    template.innerHTML = embed.getAttribute(EMBED_ATTRIBUTE) ?? '';
    embed.replaceWith(template.content);
  }
  // An editor nobody has typed in holds one empty paragraph. That is "no body".
  if (copy.children.length <= 1 && isEmptyBlock(copy) && !copy.querySelector('iframe')) return '';
  return cleanBody(copy.innerHTML);
}

/**
 * Removes styling the browser adds when it joins two blocks.
 *
 * Deleting back into a paragraph from a heading wraps the moved text in a span
 * that copies the heading's computed size and colour. Colour is a property this
 * editor stores, so without this the copy would be saved as if it were chosen.
 * A size is never ours, which is what gives the browser's spans away.
 */
export function stripBrowserStyles(root: HTMLElement): void {
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('[style]'))) {
    // A picture's style is its layout, which this editor wrote.
    if (element.tagName === 'IMG') continue;
    const foreign = Array.from(element.style).some(
      (property) => !['color', 'background-color', 'text-align'].includes(property),
    );
    if (!foreign) continue;
    element.removeAttribute('style');
    if (element.tagName === 'SPAN' && element.attributes.length === 0) {
      element.replaceWith(...Array.from(element.childNodes));
    }
  }
}
