/**
 * UI · kit/rich-text/serialise.ts
 * Between what is stored and what is edited.
 *
 * Three things differ. A video is a player in the store and a labelled block
 * here, because a live player swallows the clicks that would select it and
 * reloads on every undo. And the surface may hold an empty last paragraph to
 * type into, which is not content. And the surface shows every space there is,
 * so that one typed at the end of a line, or first in a run of bold, is not
 * lost: spaces a reader never sees are taken out on the way in, and a second
 * space in a row is made one that lasts on the way out.
 *
 * Both directions run the server's own sanitiser with the server's own profile,
 * so what this emits is what the save keeps.
 * Layer: ui (DOM only, no React).
 */

import { sanitiseRichText } from '@deservefirst/contracts';

import { EMBED_ATTRIBUTE, TAIL_ATTRIBUTE, isBlockLike, isEmptyBlock, nestLists } from './dom';

export const cleanBody = (html: string): string => sanitiseRichText(html, 'staffContent').html;

/** Collapses white space as a page would show it: single, and none at the edge of a block. */
function tidySpaces(root: Node): void {
  /** The text the latest space ended, while nothing visible has followed it. */
  let trailing: Text | null = null;
  // The very start of a fragment is not an edge: it may be joining a sentence.
  let swallow = false;

  const edge = () => {
    if (trailing) trailing.data = trailing.data.replace(/ $/, '');
    trailing = null;
    swallow = true;
  };
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      const text = node as Text;
      text.data = text.data.replace(/[ \t\r\n\f]+/g, ' ');
      if (swallow) text.data = text.data.replace(/^ /, '');
      if (text.data === '') return;
      trailing = text.data.endsWith(' ') ? text : null;
      swallow = trailing !== null;
      return;
    }
    const element = node as Element;
    if (element.tagName === 'PRE') return edge();
    const breaks = isBlockLike(node) || element.tagName === 'BR';
    if (breaks) edge();
    if (['IMG', 'IFRAME', 'VIDEO'].includes(element.tagName)) {
      trailing = null;
      swallow = false;
      return;
    }
    for (const child of Array.from(node.childNodes)) walk(child);
    if (breaks) edge();
  };
  walk(root);
  root.normalize();
}

/**
 * A page shows two spaces as one, so every second one is written as one that
 * stays, whichever side of a formatted word each of them is on.
 */
function keepSpaces(root: Element): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let afterSpace = false;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType !== 3) {
      if (isBlockLike(node) || ['BR', 'IMG'].includes(node.nodeName)) afterSpace = false;
      continue;
    }
    const text = node as Text;
    if (text.data === '' || text.parentElement?.closest('pre')) continue;
    const kept = text.data.replace(/ +/g, (run, at: number) =>
      (afterSpace && at === 0 ? `\u00a0${run.slice(1)}` : run).replace(/ {2}/g, ' \u00a0'),
    );
    if (kept !== text.data) text.data = kept;
    afterSpace = kept.endsWith(' ');
  }
}

/** Stored markup as nodes the surface can hold. */
export function toEditable(html: string, embedLabel: (title: string) => string): string {
  const template = document.createElement('template');
  template.innerHTML = cleanBody(html);
  nestLists(template.content);
  tidySpaces(template.content);
  for (const frame of Array.from(template.content.querySelectorAll('iframe, video'))) {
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
  if (copy.children.length <= 1 && isEmptyBlock(copy) && !copy.querySelector('iframe, video')) return '';
  keepSpaces(copy);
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
