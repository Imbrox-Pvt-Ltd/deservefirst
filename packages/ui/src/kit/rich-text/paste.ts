/**
 * UI · kit/rich-text/paste.ts
 * Pasted markup, reduced to what the person meant by it.
 *
 * A word processor says "bold" with a font weight, "list item" with a paragraph
 * and a typed bullet, and "nothing in particular" with forty properties. The
 * sanitiser alone would drop all of it equally, so the meaning is read out
 * first and the rest is let go. Colours are let go too: copied text carries the
 * page's own black on every run, and keeping that would fight the theme.
 * Layer: ui (DOM only, no React).
 */

import { ORDINARY_TEXT_MAX } from '@deservefirst/contracts';

import { cleanBody } from './serialise';

export const CLIPBOARD_MARK = 'data-df-rich-text';

export interface PasteResult {
  readonly html: string;
  /** Pictures that came as local files or inline data, which cannot be stored. */
  readonly droppedImages: number;
}

const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,ul,ol,li,table,blockquote,pre,div,section,article,hr';

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Plain text: a blank line starts a paragraph, a single break stays a break. */
export function htmlFromText(text: string): string {
  const paragraphs = text.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '').split(/\n{2,}/);
  const lines = (part: string) => escape(part).replace(/\n/g, '<br>');
  return paragraphs.length === 1
    ? lines(paragraphs[0]!)
    : paragraphs.map((part) => `<p>${lines(part)}</p>`).join('');
}

function wrapContents(element: Element, tag: string): void {
  const wrapper = element.ownerDocument.createElement(tag);
  wrapper.append(...Array.from(element.childNodes));
  element.append(wrapper);
}

const unwrap = (element: Element) => element.replaceWith(...Array.from(element.childNodes));

/**
 * The number a typed marker stands for: `3.` and `1.2.3` are 3, `(a)` is 1.
 * Null for a bullet. A letter is only read as the first of its list, or as the
 * next one: "i." is the ninth letter after "h." and the first numeral elsewhere.
 */
function numberOf(marker: string, next: number): number | null {
  const typed = marker.trim().slice(0, 40);
  const last = /^\(?(?:\d+[.)])*(\d+|[a-z]{1,4})[.)]?$/i.exec(typed)?.[1];
  if (!last || !/[.)]/.test(typed)) return null;
  if (/^\d/.test(last)) return Number(last);
  return /^[ai]$/i.test(last) && !(next === 9 && /^i$/i.test(last)) ? 1 : next;
}

/** Word's "lists": paragraphs that carry a level and a typed marker. */
function rebuildWordLists(body: HTMLElement): void {
  /** The open lists, outermost first. `next` is the number the next item would get. */
  const stack: { level: number; list: HTMLElement; ordered: boolean; next: number }[] = [];
  let previous: Element | null = null;
  for (const paragraph of Array.from(body.querySelectorAll<HTMLElement>('p'))) {
    // Word writes a few hundred characters, and the pattern below is slow on many thousands.
    const style = (paragraph.getAttribute('style') ?? '').slice(0, ORDINARY_TEXT_MAX);
    // slow-pattern: ORDINARY_TEXT_MAX, cut above.
    const level = Number(/mso-list:[^;]*level(\d)/i.exec(style)?.[1] ?? 0);
    if (level === 0) {
      stack.length = 0;
      previous = null;
      continue;
    }
    const marker = Array.from(paragraph.querySelectorAll('span')).find((span) =>
      /mso-list:\s*ignore/i.test(span.getAttribute('style') ?? ''),
    );
    marker?.remove();

    if (previous && paragraph.previousElementSibling !== previous) stack.length = 0;
    while (stack.length > 0 && stack[stack.length - 1]!.level > level) stack.pop();
    let top = stack[stack.length - 1];
    const number = numberOf(marker?.textContent ?? '', top?.level === level ? top.next : 1);
    const ordered = number !== null;
    // Bullets after numbers, or numbers that begin again: another list, beside this one.
    if (top?.level === level && (top.ordered !== ordered || (ordered && top.next !== number))) {
      stack.pop();
      top = stack[stack.length - 1];
    }
    if (!top || top.level < level) {
      const list = body.ownerDocument.createElement(ordered ? 'ol' : 'ul');
      if (ordered && number !== 1) list.setAttribute('start', String(number));
      const holder = top?.list.lastElementChild;
      if (holder) holder.append(list);
      else paragraph.before(list);
      top = { level, list, ordered, next: number ?? 1 };
      stack.push(top);
    }
    const item = body.ownerDocument.createElement('li');
    item.append(...Array.from(paragraph.childNodes));
    top.list.append(item);
    top.next += 1;
    paragraph.remove();
    previous = stack[0]!.list;
  }
}

export function cleanPastedHtml(source: string): PasteResult {
  const page = new DOMParser().parseFromString(source, 'text/html');
  const { body } = page;

  // Copied from this editor: already in the stored grammar, colours included.
  const own = body.querySelector(`[${CLIPBOARD_MARK}]`);
  if (own) return { html: cleanBody(own.innerHTML), droppedImages: 0 };

  for (const element of Array.from(body.querySelectorAll('script,style,meta,link,title,xml,noscript,template,svg,button,input,select,textarea'))) {
    element.remove();
  }
  const comments = page.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const found: Node[] = [];
  while (comments.nextNode()) found.push(comments.currentNode);
  for (const comment of found) (comment as ChildNode).remove();

  rebuildWordLists(body);

  for (const element of Array.from(body.querySelectorAll<HTMLElement>('*'))) {
    const { fontWeight, fontStyle, textDecorationLine, textDecoration } = element.style;
    const line = `${textDecorationLine} ${textDecoration}`;
    const tag = element.tagName;
    const heading = /^H[1-6]$/.test(tag);
    const bold = fontWeight === 'bold' || fontWeight === 'bolder' || Number(fontWeight) >= 600;
    const notBold = fontWeight === 'normal' || (fontWeight !== '' && Number(fontWeight) < 600);

    if ((tag === 'B' || tag === 'STRONG') && notBold) {
      unwrap(element);
      continue;
    }
    if (element.textContent !== '' && !element.querySelector(BLOCKS)) {
      if (bold && !heading && tag !== 'B' && tag !== 'STRONG') wrapContents(element, 'strong');
      if (fontStyle === 'italic' && tag !== 'I' && tag !== 'EM') wrapContents(element, 'em');
      if (line.includes('underline') && tag !== 'U' && !element.closest('a')) wrapContents(element, 'u');
      if (line.includes('line-through') && tag !== 'S') wrapContents(element, 's');
    }
    element.removeAttribute('style');
    element.removeAttribute('title');
  }

  for (const element of Array.from(body.querySelectorAll('strike,del'))) {
    const next = page.createElement('s');
    next.append(...Array.from(element.childNodes));
    element.replaceWith(next);
  }
  for (const element of Array.from(body.querySelectorAll('div,section,article,main,header,footer,figure,figcaption')).reverse()) {
    if (element.querySelector(BLOCKS) || (element.textContent ?? '').trim() === '') {
      unwrap(element);
    } else {
      const paragraph = page.createElement('p');
      paragraph.append(...Array.from(element.childNodes));
      element.replaceWith(paragraph);
    }
  }
  for (const span of Array.from(body.querySelectorAll('span,font'))) unwrap(span);
  for (const paragraph of Array.from(body.querySelectorAll('li > p:only-child, td > p:only-child, th > p:only-child'))) {
    unwrap(paragraph);
  }

  let droppedImages = 0;
  for (const image of Array.from(body.querySelectorAll('img'))) {
    if (!/^https?:\/\//i.test(image.getAttribute('src') ?? '')) {
      image.remove();
      droppedImages += 1;
    }
  }

  const texts = page.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode as Text;
    if (!text.parentElement?.closest('pre')) text.data = text.data.replace(/[\r\n\t ]+/g, ' ');
  }
  for (const paragraph of Array.from(body.querySelectorAll('p,h1,h2,h3,h4,h5,h6'))) {
    if ((paragraph.textContent ?? '').trim() === '' && !paragraph.querySelector('img')) paragraph.remove();
  }
  body.normalize();

  // An address the sanitiser refused leaves a link to nowhere around the words.
  // So does one to a note or heading in the document this came from: what it
  // points at has lost its name, which no stored text may carry.
  body.innerHTML = cleanBody(body.innerHTML);
  for (const anchor of Array.from(body.querySelectorAll('a:not([href]), a[href^="#"]'))) unwrap(anchor);
  return { html: body.innerHTML.trim(), droppedImages };
}
