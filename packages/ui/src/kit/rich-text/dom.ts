/**
 * UI · kit/rich-text/dom.ts
 * The editor's operations on its own document: marks, blocks, lists, links.
 *
 * Written as plain DOM edits rather than `document.execCommand`, whose output
 * differs by browser and is mostly things the sanitiser removes: a bold that
 * arrives as `<span style="font-weight: 700">` is a bold that vanishes on save.
 * Every element created here is one the `staffContent` profile keeps.
 *
 * Operations bracket the selection with two marker elements, change the tree,
 * then put the selection back where the markers ended up. A saved container and
 * offset would be wrong as soon as an operation split or replaced that node.
 * Layer: ui (DOM only, no React).
 */

const BLOCK_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'DIV', 'LI', 'TD', 'TH', 'BLOCKQUOTE', 'FIGCAPTION',
]);
/** Elements that sit where a block sits but hold no caret of their own. */
const STRUCTURE_TAGS = new Set(['UL', 'OL', 'TABLE', 'THEAD', 'TBODY', 'TR', 'HR', 'FIGURE']);
/** Blocks whose tag can be swapped without breaking what surrounds them. */
const PLAIN_BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'DIV']);
const MERGEABLE = new Set(['STRONG', 'B', 'EM', 'I', 'U', 'S', 'SUP', 'SUB', 'CODE', 'SPAN', 'A']);

export const EMBED_ATTRIBUTE = 'data-df-embed';
export const TAIL_ATTRIBUTE = 'data-df-tail';
const MARKER = 'data-df-marker';

export type Mark = 'bold' | 'italic' | 'underline';
export const MARK_TAGS: Readonly<Record<Mark, readonly string[]>> = {
  bold: ['STRONG', 'B'],
  italic: ['EM', 'I'],
  underline: ['U'],
};
export type InlineStyle = 'color' | 'background-color';
export type BlockTag = 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'pre';
/** What the style menu offers: a block, or a quote around one. */
export type TextStyle = BlockTag | 'quote';
export type Alignment = 'left' | 'center' | 'right' | 'justify';
export type ListTag = 'ul' | 'ol';

const isElement = (node: Node | null): node is HTMLElement => node?.nodeType === 1;
const isText = (node: Node | null): node is Text => node?.nodeType === 3;
export const isBlockLike = (node: Node | null): boolean =>
  isElement(node) && (BLOCK_TAGS.has(node.tagName) || STRUCTURE_TAGS.has(node.tagName));
const isEmbed = (node: Node | null): boolean =>
  isElement(node) && node.hasAttribute(EMBED_ATTRIBUTE);
const isMarker = (node: Node | null): boolean => isElement(node) && node.hasAttribute(MARKER);

export function closest(node: Node | null, root: Node, tags: readonly string[]): HTMLElement | null {
  for (let at = node; at && at !== root; at = at.parentNode) {
    if (isElement(at) && tags.includes(at.tagName)) return at;
  }
  return null;
}

export function closestBlock(node: Node | null, root: Node): HTMLElement | null {
  for (let at = node; at && at !== root; at = at.parentNode) {
    if (isElement(at) && BLOCK_TAGS.has(at.tagName)) return at;
  }
  return null;
}

const childrenOf = (node: Node): ChildNode[] => Array.from(node.childNodes);
const elementsIn = (root: Element, selector: string): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(selector));

export function unwrap(element: Element): void {
  element.replaceWith(...childrenOf(element));
}

function rename(element: HTMLElement, tag: string): HTMLElement {
  if (element.tagName === tag.toUpperCase()) return element;
  const next = element.ownerDocument.createElement(tag);
  for (const { name, value } of Array.from(element.attributes)) next.setAttribute(name, value);
  next.append(...childrenOf(element));
  element.replaceWith(next);
  return next;
}

/** Nothing in it a person would see, markers aside. */
export function isEmptyBlock(element: Element | DocumentFragment): boolean {
  return (
    (element.textContent ?? '').replace(/\u200b/g, '') === '' &&
    !element.querySelector(`img, hr, table, li, [${EMBED_ATTRIBUTE}]`)
  );
}

/** A block with no content collapses to no height, and a caret cannot enter it. */
export function fill(element: Element): void {
  if (isEmptyBlock(element) && !element.querySelector('br')) {
    element.append(element.ownerDocument.createElement('br'));
  }
}

/** Puts text typed straight into the surface, or into a body that never had one, in a paragraph. */
export function ensureBlocks(root: HTMLElement): void {
  let paragraph: HTMLElement | null = null;
  for (const child of childrenOf(root)) {
    if (isBlockLike(child)) {
      paragraph = null;
      continue;
    }
    if (isText(child) && child.data.trim() === '' && !paragraph) continue;
    if (!paragraph) {
      paragraph = root.ownerDocument.createElement('p');
      child.before(paragraph);
    }
    paragraph.append(child);
  }
  if (!root.firstElementChild) {
    const empty = root.ownerDocument.createElement('p');
    empty.append(root.ownerDocument.createElement('br'));
    root.append(empty);
  }
}

// --- selection ----------------------------------------------------------------

export interface Bracket {
  readonly root: HTMLElement;
  readonly start: HTMLElement;
  readonly end: HTMLElement;
}

/**
 * Runs an operation with the selection held by markers, and returns the range
 * where the markers finished.
 */
export function withBracket(
  root: HTMLElement,
  range: Range,
  operate: (bracket: Bracket) => void,
): Range {
  const document = root.ownerDocument;
  // Firefox puts the caret beside the empty line it was asked to enter.
  if (range.collapsed && range.startContainer === root) {
    const beside = [root.childNodes[range.startOffset], root.childNodes[range.startOffset - 1]]
      .find((node) => isElement(node ?? null) && PLAIN_BLOCKS.has((node as Element).tagName) && isEmptyBlock(node as Element));
    if (beside) {
      range = document.createRange();
      range.setStart(beside, 0);
    }
  }
  const marker = (): HTMLElement => {
    const element = document.createElement('span');
    element.setAttribute(MARKER, '');
    return element;
  };
  const start = marker();
  const end = marker();

  const tail = range.cloneRange();
  tail.collapse(false);
  tail.insertNode(end);
  const head = range.cloneRange();
  head.collapse(true);
  head.insertNode(start);
  // A collapsed range inserts both at one point; the order must still hold.
  if (start.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_PRECEDING) end.before(start);

  ensureBlocks(root);
  operate({ root, start, end });

  const result = document.createRange();
  if (start.isConnected && end.isConnected) {
    result.setStartAfter(start);
    result.setEndBefore(end);
  } else {
    result.selectNodeContents(root);
    result.collapse(false);
  }
  const blocks = [closestBlock(start, root), closestBlock(end, root)];
  start.remove();
  end.remove();
  // A marker can be all that was holding a wrapper open, so tidy once more.
  // Normalised first, because an empty text node still counts as content.
  root.normalize();
  for (const block of new Set(blocks)) if (block?.isConnected) tidyInline(block);
  root.normalize();
  for (const block of blocks) if (block?.isConnected) fill(block);
  return result;
}

/** Text, images, breaks and embeds between the markers, in document order. */
function leaves({ root, start, end }: Bracket): Node[] {
  const found: Node[] = [];
  let inside = false;
  const walk = (node: Node): boolean => {
    if (node === start) {
      inside = true;
      return true;
    }
    if (node === end) return false;
    if (isText(node)) {
      const structural = isElement(node.parentNode) && STRUCTURE_TAGS.has(node.parentNode.tagName);
      if (inside && node.data !== '' && !structural && closestBlock(node, root)) found.push(node);
      return true;
    }
    if (isEmbed(node) || (isElement(node) && ['IMG', 'BR'].includes(node.tagName))) {
      if (inside) found.push(node);
      return true;
    }
    return childrenOf(node).every(walk);
  };
  walk(root);
  return found;
}

function selectedBlocks(bracket: Bracket): HTMLElement[] {
  const blocks = new Set<HTMLElement>();
  const first = closestBlock(bracket.start, bracket.root);
  const inside = leaves(bracket);
  if (first) blocks.add(first);
  for (const leaf of inside) {
    const block = closestBlock(leaf, bracket.root);
    if (block) blocks.add(block);
  }
  return [...blocks];
}

// --- inline -------------------------------------------------------------------

/** Splits `ancestor` so that it holds `node` and nothing beside it. */
function isolate(node: Node, ancestor: HTMLElement): void {
  for (let child = node; child !== ancestor; ) {
    const parent = child.parentNode as HTMLElement;
    if (child.previousSibling) {
      const before = parent.cloneNode(false) as HTMLElement;
      while (parent.firstChild && parent.firstChild !== child) before.append(parent.firstChild);
      parent.before(before);
    }
    if (child.nextSibling) {
      const after = parent.cloneNode(false) as HTMLElement;
      while (child.nextSibling) after.append(child.nextSibling);
      parent.after(after);
    }
    child = parent;
  }
}

function sameElement(left: HTMLElement, right: HTMLElement): boolean {
  return (
    left.tagName === right.tagName &&
    left.attributes.length === right.attributes.length &&
    Array.from(left.attributes).every(({ name, value }) => right.getAttribute(name) === value)
  );
}

/** Drops wrappers left empty and joins neighbours that say the same thing. */
export function tidyInline(block: HTMLElement): void {
  for (const element of elementsIn(block, '*').reverse()) {
    if (!MERGEABLE.has(element.tagName) || isEmbed(element) || isMarker(element)) continue;
    if (!element.firstChild) {
      element.remove();
      continue;
    }
    if (element.tagName === 'SPAN' && element.attributes.length === 0) {
      unwrap(element);
      continue;
    }
    // Look past markers: they are about to go, and would keep the halves apart.
    const between: ChildNode[] = [];
    let next = element.nextSibling;
    while (next && (isMarker(next) || (isText(next) && next.data === ''))) {
      between.push(next);
      next = next.nextSibling;
    }
    if (isElement(next) && !isEmbed(next) && !isMarker(next) && sameElement(element, next)) {
      element.append(...between, ...childrenOf(next));
      next.remove();
    }
  }
}

const tidyAround = (nodes: readonly Node[], root: HTMLElement): void => {
  for (const block of new Set(nodes.map((node) => closestBlock(node, root)))) {
    if (block?.isConnected) tidyInline(block);
  }
};

/** Turns a mark on or off for exactly these nodes. */
export function applyMark(root: HTMLElement, nodes: readonly Node[], mark: Mark, on: boolean): void {
  const tags = MARK_TAGS[mark];
  for (const node of nodes) {
    const current = closest(node, root, tags);
    if (on && !current) {
      const wrapper = root.ownerDocument.createElement(tags[0]!.toLowerCase());
      (node as ChildNode).replaceWith(wrapper);
      wrapper.append(node);
    }
    if (!on) {
      for (let holder = current; holder; holder = closest(node, root, tags)) {
        isolate(node, holder);
        unwrap(holder);
      }
    }
  }
  tidyAround(nodes, root);
}

/** Returns false when nothing was selected to mark, so the caller can remember it. */
export function toggleMark(bracket: Bracket, mark: Mark): boolean {
  const nodes = leaves(bracket).filter(isText);
  if (nodes.length === 0) return false;
  const active = nodes.every((node) => closest(node, bracket.root, MARK_TAGS[mark]));
  applyMark(bracket.root, nodes, mark, !active);
  return true;
}

function dropEmptyStyle(element: HTMLElement): void {
  if ((element.getAttribute('style') ?? '').trim() === '') element.removeAttribute('style');
}

export function applyInlineStyle(
  root: HTMLElement,
  nodes: readonly Node[],
  property: InlineStyle,
  value: string | null,
): void {
  for (const node of nodes) {
    for (;;) {
      let holder: HTMLElement | null = closest(node, root, ['SPAN']);
      while (holder && holder.style.getPropertyValue(property) === '') {
        holder = closest(holder.parentNode, root, ['SPAN']);
      }
      if (!holder) break;
      isolate(node, holder);
      holder.style.removeProperty(property);
      dropEmptyStyle(holder);
    }
    if (value !== null) {
      const parent = node.parentNode;
      if (isElement(parent) && parent.tagName === 'SPAN' && parent.childNodes.length === 1) {
        parent.style.setProperty(property, value);
      } else {
        const span = root.ownerDocument.createElement('span');
        span.style.setProperty(property, value);
        (node as ChildNode).replaceWith(span);
        span.append(node);
      }
    }
  }
  tidyAround(nodes, root);
}

export function setInlineStyle(bracket: Bracket, property: InlineStyle, value: string | null): boolean {
  const nodes = leaves(bracket).filter(isText);
  if (nodes.length === 0) return false;
  applyInlineStyle(bracket.root, nodes, property, value);
  return true;
}

export interface LinkValue {
  readonly href: string;
  readonly newTab: boolean;
  /** Shown when somebody points at the link. Left as it was when not given. */
  readonly title?: string;
}

function writeLink(anchor: HTMLElement, link: LinkValue): void {
  anchor.setAttribute('href', link.href);
  if (link.title) anchor.setAttribute('title', link.title);
  else if (link.title === '') anchor.removeAttribute('title');
  if (link.newTab) {
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener noreferrer');
  } else {
    anchor.removeAttribute('target');
    // Only the value this editor writes; `nofollow` is somebody's decision.
    if (anchor.getAttribute('rel') === 'noopener noreferrer') anchor.removeAttribute('rel');
  }
}

/** Links the selection, or the link the caret is in, or inserts `text` as a link. */
export function setLink(bracket: Bracket, link: LinkValue, text: string): void {
  const { root, start, end } = bracket;
  const nodes = leaves(bracket).filter((node) => isText(node) || (isElement(node) && node.tagName === 'IMG'));
  if (nodes.length === 0) {
    const existing = closest(start, root, ['A']);
    if (existing) {
      writeLink(existing, link);
      return;
    }
    const anchor = root.ownerDocument.createElement('a');
    anchor.textContent = text || link.href;
    writeLink(anchor, link);
    start.before(anchor);
    return;
  }
  for (const node of nodes) {
    const existing = closest(node, root, ['A']);
    if (existing) {
      isolate(node, existing);
      writeLink(existing, link);
      continue;
    }
    const anchor = root.ownerDocument.createElement('a');
    writeLink(anchor, link);
    (node as ChildNode).replaceWith(anchor);
    anchor.append(node);
  }
  tidyAround([...nodes, end], root);
}

/** Takes the link off the selection, or off the whole link the caret is in. */
export function removeLink(bracket: Bracket): void {
  const nodes = leaves(bracket);
  const anchors = new Set<HTMLElement>();
  for (const node of nodes) {
    const anchor = closest(node, bracket.root, ['A']);
    if (!anchor) continue;
    isolate(node, anchor);
    anchors.add(anchor);
  }
  if (nodes.length === 0) {
    const anchor = closest(bracket.start, bracket.root, ['A']);
    if (anchor) anchors.add(anchor);
  }
  for (const anchor of anchors) unwrap(anchor);
}

// --- blocks -------------------------------------------------------------------

/** Wraps the run of inline content around `node` inside a cell, item or quote. */
function wrapRun(node: Node, block: HTMLElement, tag: string): HTMLElement {
  let anchor = node;
  while (anchor.parentNode !== block) anchor = anchor.parentNode as Node;
  let first = anchor;
  while (first.previousSibling && !isBlockLike(first.previousSibling)) first = first.previousSibling;
  const wrapper = block.ownerDocument.createElement(tag);
  (first as ChildNode).before(wrapper);
  while (wrapper.nextSibling && !isBlockLike(wrapper.nextSibling)) wrapper.append(wrapper.nextSibling);
  return wrapper;
}

function firstInline(block: HTMLElement, bracket: Bracket): Node | null {
  if (block.contains(bracket.start) && closestBlock(bracket.start, bracket.root) === block) {
    return bracket.start;
  }
  return leaves(bracket).find((leaf) => closestBlock(leaf, bracket.root) === block) ?? null;
}

export function setBlock(bracket: Bracket, tag: BlockTag): void {
  for (const block of selectedBlocks(bracket)) {
    if (PLAIN_BLOCKS.has(block.tagName)) {
      rename(block, tag);
      continue;
    }
    // A cell or an item keeps its own element and gains a block inside it.
    const node = tag === 'p' ? null : firstInline(block, bracket);
    if (node) wrapRun(node, block, tag);
  }
}

/** One style from the menu: a quote is one of them, so choosing another ends it. */
export function setStyle(bracket: Bracket, style: TextStyle): void {
  const quoted = selectedBlocks(bracket).map((block) => closest(block, bracket.root, ['BLOCKQUOTE']));
  const all = quoted.length > 0 && quoted.every(Boolean);
  if (style === 'quote') {
    if (!all) toggleQuote(bracket);
    return;
  }
  if (all) toggleQuote(bracket);
  setBlock(bracket, style);
}

export function setAlignment(bracket: Bracket, value: Alignment): void {
  for (const block of selectedBlocks(bracket)) {
    // Left is how text already reads, so it is stored as nothing at all.
    if (value === 'left') block.style.removeProperty('text-align');
    else block.style.setProperty('text-align', value);
    dropEmptyStyle(block);
  }
}

/** The child of the nearest container that holds this block: what a list or quote wraps. */
function placed(block: HTMLElement, root: HTMLElement): HTMLElement {
  let at = block;
  while (
    at.parentElement &&
    at.parentElement !== root &&
    !['TD', 'TH', 'BLOCKQUOTE', 'DIV', 'LI'].includes(at.parentElement.tagName)
  ) {
    at = at.parentElement;
  }
  return at;
}

export function toggleQuote(bracket: Bracket): void {
  const { root } = bracket;
  const blocks = selectedBlocks(bracket);
  const quotes = blocks.map((block) => closest(block, root, ['BLOCKQUOTE']));
  if (quotes.length > 0 && quotes.every(Boolean)) {
    for (const quote of new Set(quotes)) {
      const parent = quote!.parentElement;
      unwrap(quote!);
      if (parent === root) ensureBlocks(root);
    }
    return;
  }
  let quote: HTMLElement | null = null;
  for (const block of blocks) {
    if (['TD', 'TH'].includes(block.tagName)) {
      const node = firstInline(block, bracket);
      if (node) wrapRun(node, block, 'blockquote');
      continue;
    }
    if (quote?.contains(block) || closest(block, root, ['BLOCKQUOTE'])) continue;
    const item = placed(block, root);
    if (!quote || quote.nextElementSibling !== item) {
      quote = root.ownerDocument.createElement('blockquote');
      item.before(quote);
    }
    quote.append(item);
  }
}

const LISTS = ['UL', 'OL'];
const isList = (node: Node | null): node is HTMLElement => isElement(node) && LISTS.includes(node.tagName);

/**
 * Puts every list that stands directly in a list where HTML wants it: in the
 * item before it. Programs that share documents write it the other way, and a
 * screen reader then loses which item the inner list belongs to. With no item
 * before it there is nothing to belong to, so it loses the level instead.
 */
export function nestLists(root: ParentNode): void {
  // Outermost first, so the list above is already in its place.
  for (const list of Array.from(root.querySelectorAll<HTMLElement>('ul > ul, ul > ol, ol > ul, ol > ol'))) {
    const outer = list.parentElement!;
    let before = list.previousElementSibling;
    while (before && before.tagName !== 'LI') before = before.previousElementSibling;
    const last = before?.lastElementChild ?? null;
    if (isList(last) && last.tagName === list.tagName && !last.nextSibling) {
      last.append(...childrenOf(list));
      list.remove();
    } else if (before) before.append(list);
    else if (outer.tagName === list.tagName) unwrap(list);
    else {
      outer.before(list);
      if (outer.children.length === 0) outer.remove();
    }
  }
}

/** Lifts an item one level: into the list above, or out to a paragraph. */
function outdentItem(item: HTMLElement, root: HTMLElement): void {
  const list = item.parentElement;
  if (!isList(list)) return;
  const outer = list.parentElement;

  const following: ChildNode[] = [];
  for (let next = item.nextSibling; next; next = next.nextSibling) following.push(next);
  const rest = following.some(isElement) ? (list.cloneNode(false) as HTMLElement) : null;
  if (rest) rest.append(...following);

  if (outer && outer !== root && outer.tagName === 'LI') {
    outer.after(item);
    if (rest) item.append(rest);
  } else {
    list.after(item);
    if (rest) item.after(rest);
    const style = item.getAttribute('style');
    let paragraph: HTMLElement | null = null;
    for (const child of childrenOf(item)) {
      if (isBlockLike(child)) {
        paragraph = null;
        continue;
      }
      if (!paragraph) {
        paragraph = root.ownerDocument.createElement('p');
        if (style) paragraph.setAttribute('style', style);
        child.before(paragraph);
      }
      paragraph.append(child);
    }
    unwrap(item);
  }
  if (!list.firstElementChild) list.remove();
}

function selectedItems(bracket: Bracket): HTMLElement[] {
  const items = new Set<HTMLElement>();
  for (const block of selectedBlocks(bracket)) {
    const item = closest(block, bracket.root, ['LI']);
    if (item) items.add(item);
  }
  // A nested item moves with the one that holds it.
  return [...items].filter((item) => ![...items].some((other) => other !== item && other.contains(item)));
}

export function toggleList(bracket: Bracket, tag: ListTag): void {
  const { root } = bracket;
  const blocks = selectedBlocks(bracket);
  const items = blocks.map((block) => closest(block, root, ['LI']));

  if (items.length > 0 && items.every(Boolean)) {
    const lists = new Set(items.map((item) => item!.parentElement).filter(isList));
    if ([...lists].every((list) => list.tagName === tag.toUpperCase())) {
      for (const item of selectedItems(bracket)) outdentItem(item, root);
    } else {
      for (const list of lists) rename(list, tag);
    }
    return;
  }

  let list: HTMLElement | null = null;
  for (const block of blocks) {
    if (closest(block, root, ['LI'])) continue;
    const plain = PLAIN_BLOCKS.has(block.tagName)
      ? block
      : (() => {
          const node = firstInline(block, bracket);
          return node ? wrapRun(node, block, 'p') : null;
        })();
    if (!plain) continue;

    if (!list || list.nextElementSibling !== plain) {
      const previous: Element | null = plain.previousElementSibling;
      if (isList(previous) && previous.tagName === tag.toUpperCase()) {
        list = previous;
      } else {
        list = root.ownerDocument.createElement(tag);
        plain.before(list);
      }
    }
    list.append(rename(plain, 'li'));
  }
  const next = list?.nextElementSibling ?? null;
  if (list && isList(next) && next.tagName === list.tagName) {
    list.append(...childrenOf(next));
    next.remove();
  }
}

export function canIndent(node: Node | null, root: HTMLElement): boolean {
  return closest(node, root, ['LI'])?.previousElementSibling?.tagName === 'LI';
}

export function indentList(bracket: Bracket): void {
  for (const item of selectedItems(bracket)) {
    const previous = item.previousElementSibling;
    if (!isElement(previous) || previous.tagName !== 'LI') continue;
    let nested: HTMLElement | null = isList(previous.lastElementChild) ? previous.lastElementChild : null;
    if (!nested) {
      nested = item.parentElement!.cloneNode(false) as HTMLElement;
      previous.append(nested);
    }
    nested.append(item);
  }
}

export function outdentList(bracket: Bracket): void {
  // Last first: lifting an item re-parents the ones after it.
  for (const item of selectedItems(bracket).reverse()) outdentItem(item, bracket.root);
}

export function clearFormatting(bracket: Bracket): void {
  const { root } = bracket;
  const nodes = leaves(bracket).filter(isText);
  const tags = ['STRONG', 'B', 'EM', 'I', 'U', 'S', 'SUP', 'SUB', 'CODE', 'SPAN'];
  for (const node of nodes) {
    for (let holder = closest(node, root, tags); holder; holder = closest(node, root, tags)) {
      isolate(node, holder);
      unwrap(holder);
    }
  }
  for (const block of selectedBlocks(bracket)) {
    block.removeAttribute('style');
    if (/^(H[1-6]|PRE)$/.test(block.tagName)) rename(block, 'p');
  }
  tidyAround(nodes, root);
}

// --- insertion and deletion -----------------------------------------------------

/** Deletes the selection and joins what is left of its first and last block. */
export function deleteSelection(root: HTMLElement, range: Range): Range {
  if (range.collapsed) return range;
  return withBracket(root, range, ({ start, end }) => {
    const first = closestBlock(start, root);
    const last = closestBlock(end, root);
    const inner = root.ownerDocument.createRange();
    inner.setStartAfter(start);
    inner.setEndBefore(end);
    inner.deleteContents();
    const cell = (block: HTMLElement | null) => closest(block, root, ['TD', 'TH']);
    if (!first || !last || first === last || cell(first) !== cell(last)) return;
    if (first.contains(last) || last.contains(first)) return;

    const inline = childrenOf(last);
    const stop = inline.findIndex(isBlockLike);
    first.append(...(stop === -1 ? inline : inline.slice(0, stop)));
    for (let at: HTMLElement | null = last; at && at !== root && !at.firstChild; ) {
      const parent: HTMLElement | null = at.parentElement;
      at.remove();
      at = parent;
    }
  });
}

const parse = (root: HTMLElement, html: string): DocumentFragment => {
  const template = root.ownerDocument.createElement('template');
  template.innerHTML = html;
  return root.ownerDocument.importNode(template.content, true);
};

/** Keeps somewhere to type after a table, a video or an image at the very end. */
export function ensureTail(root: HTMLElement): void {
  const last = root.lastElementChild;
  if (!last || (BLOCK_TAGS.has(last.tagName) && !last.querySelector(`[${EMBED_ATTRIBUTE}]`))) return;
  root.append(emptyLine(root));
}

/** A line to type into, which is not content until something is typed. */
function emptyLine(root: HTMLElement): HTMLElement {
  const line = root.ownerDocument.createElement('p');
  line.setAttribute(TAIL_ATTRIBUTE, '');
  line.append(root.ownerDocument.createElement('br'));
  return line;
}

/**
 * Inserts markup at the caret. Inline content joins the line it lands in; block
 * content splits it, so a pasted heading is never nested inside a paragraph.
 */
export function insertHtml(root: HTMLElement, range: Range, html: string): Range {
  const cleared = deleteSelection(root, range);
  return withBracket(root, cleared, ({ start, end }) => {
    const content = parse(root, html);
    for (const child of childrenOf(content)) {
      if (isText(child) && child.data.trim() === '' && content.querySelector('p,h1,h2,h3,h4,h5,h6,ul,ol,table,blockquote,pre,div,hr')) {
        child.remove();
      }
    }
    const nodes = childrenOf(content);
    const lastNode = nodes[nodes.length - 1];
    if (!lastNode) return;
    // A new, empty table is there to be filled in, from its first cell.
    const firstCell =
      isElement(lastNode) && lastNode.tagName === 'TABLE' && nodes.length === 1 && (lastNode.textContent ?? '') === ''
        ? lastNode.querySelector('th, td')
        : null;
    const block = closestBlock(start, root);
    for (const filler of block && isEmptyBlock(block) ? elementsIn(block, 'br') : []) filler.remove();

    if (!nodes.some(isBlockLike) || !block || !PLAIN_BLOCKS.has(block.tagName)) {
      if (block && !PLAIN_BLOCKS.has(block.tagName) && nodes.some(isBlockLike)) {
        // Inside a cell or an item there is no paragraph to split.
        let at: Node = start;
        while (at.parentNode !== block) at = at.parentNode as Node;
        if (at !== start) isolate(start, at as HTMLElement);
        (at as ChildNode).before(...nodes);
        // Behind a video there is nowhere to type, unless words follow in the same cell.
        const rest = root.ownerDocument.createRange();
        rest.setStartAfter(end);
        rest.setEnd(block, block.childNodes.length);
        if (!firstCell && isEmptyBlock(rest.cloneContents())) {
          const line = emptyLine(root);
          (at as ChildNode).before(line);
          line.prepend(start, end);
        }
      } else {
        start.before(...nodes);
      }
      firstCell?.prepend(start, end);
      return;
    }

    const tail = block.cloneNode(false) as HTMLElement;
    const after = root.ownerDocument.createRange();
    after.setStartBefore(start);
    after.setEnd(block, block.childNodes.length);
    tail.append(after.extractContents());
    block.after(...nodes, tail);
    if (isEmptyBlock(block)) block.remove();

    // The caret belongs at the end of what was inserted when that holds text.
    let target: Node = lastNode;
    while (isElement(target) && !isEmbed(target) && target.tagName !== 'TABLE' && isBlockLike(target.lastChild)) {
      target = target.lastChild as Node;
    }
    // Behind a video it does not: engines disagree on where a caret there would type.
    const holdsText =
      isElement(target) && BLOCK_TAGS.has(target.tagName) && !isEmptyBlock(target) && !isEmbed(target.lastChild);
    if (isEmptyBlock(tail) && holdsText) {
      (target as HTMLElement).append(start, end);
      tail.remove();
    } else {
      // Left only to type into, before the next text too; it is not content until used.
      if (isEmptyBlock(tail)) tail.setAttribute(TAIL_ATTRIBUTE, '');
      fill(tail);
    }
    ensureTail(root);
    firstCell?.prepend(start, end);
  });
}

// --- tables ---------------------------------------------------------------------

export function tableHtml(rows: number, columns: number, header: boolean): string {
  const row = (cell: string) => `<tr>${cell.repeat(columns)}</tr>`;
  const head = header ? `<thead>${row('<th scope="col"><br></th>')}</thead>` : '';
  return `<table>${head}<tbody>${row('<td><br></td>').repeat(Math.max(1, rows - (header ? 1 : 0)))}</tbody></table>`;
}

const cellOf = (node: Node | null, root: HTMLElement) =>
  closest(node, root, ['TD', 'TH']) as HTMLTableCellElement | null;
const tableOf = (node: Node | null, root: HTMLElement) =>
  closest(node, root, ['TABLE']) as HTMLTableElement | null;

/**
 * Whether every cell is one by one. Rows and columns are not edited in a table
 * with merged cells: a column index means nothing there, and guessing would
 * move somebody's data under the wrong heading.
 */
export function isPlainTable(node: Node | null, root: HTMLElement): boolean {
  const table = tableOf(node, root);
  return Boolean(table) && !table!.querySelector('[colspan]:not([colspan="1"]), [rowspan]:not([rowspan="1"])');
}

export type TableEdit =
  | 'rowBefore' | 'rowAfter' | 'columnBefore' | 'columnAfter' | 'rowDelete' | 'columnDelete' | 'tableDelete';

export function editTable({ root, start, end }: Bracket, edit: TableEdit): void {
  const cell = cellOf(start, root);
  const table = tableOf(start, root);
  if (!table) return;

  const leave = () => {
    const paragraph = root.ownerDocument.createElement('p');
    paragraph.append(start, end);
    table.replaceWith(paragraph);
  };
  if (edit === 'tableDelete') {
    leave();
    return;
  }

  const row = cell?.parentElement as HTMLTableRowElement | undefined;
  if (!cell || !row || !isPlainTable(cell, root)) return;
  const blank = (like: Element | undefined, forceData = false) => {
    const header = !forceData && like?.tagName === 'TH';
    const next = root.ownerDocument.createElement(header ? 'th' : 'td');
    if (header && like!.hasAttribute('scope')) next.setAttribute('scope', like!.getAttribute('scope')!);
    next.append(root.ownerDocument.createElement('br'));
    return next;
  };
  const index = cell.cellIndex;
  const rows = Array.from(table.rows);

  if (edit === 'rowBefore') {
    const next = root.ownerDocument.createElement('tr');
    next.append(...Array.from(row.cells).map((like) => blank(like)));
    row.before(next);
    next.cells[Math.min(index, next.cells.length - 1)]?.prepend(start, end);
  } else if (edit === 'rowAfter') {
    const next = root.ownerDocument.createElement('tr');
    const inHead = row.parentElement?.tagName === 'THEAD';
    next.append(...Array.from(row.cells).map((like) => blank(like, inHead)));
    if (inHead) {
      let body = table.tBodies[0];
      if (!body) {
        body = root.ownerDocument.createElement('tbody');
        table.append(body);
      }
      body.prepend(next);
    } else {
      row.after(next);
    }
    next.cells[Math.min(index, next.cells.length - 1)]?.prepend(start, end);
  } else if (edit === 'columnBefore' || edit === 'columnAfter') {
    const before = edit === 'columnBefore';
    for (const each of rows) {
      const own = each.cells[index];
      const like = own ?? each.cells[each.cells.length - 1];
      const next = blank(like);
      if (own && before) own.before(next);
      else if (like) like.after(next);
      else each.append(next);
    }
    row.cells[before ? index : index + 1]?.prepend(start, end);
  } else if (edit === 'rowDelete') {
    if (rows.length <= 1) return leave();
    const position = rows.indexOf(row);
    const neighbour = rows[position + 1] ?? rows[position - 1]!;
    neighbour.cells[Math.min(index, neighbour.cells.length - 1)]?.prepend(start, end);
    const section = row.parentElement!;
    row.remove();
    if (section !== table && !section.firstElementChild) section.remove();
  } else {
    if (row.cells.length <= 1) return leave();
    (row.cells[index + 1] ?? row.cells[index - 1])!.prepend(start, end);
    for (const each of rows) each.cells[index]?.remove();
  }
}

/** The cell Tab moves to, or null at either end so that Tab leaves the editor. */
export function neighbourCell(node: Node | null, root: HTMLElement, back: boolean): HTMLElement | null {
  const cell = cellOf(node, root);
  const table = tableOf(node, root);
  if (!cell || !table) return null;
  const cells = Array.from(table.rows).flatMap((row) => Array.from(row.cells));
  return cells[cells.indexOf(cell) + (back ? -1 : 1)] ?? null;
}

// --- what is under the caret -------------------------------------------------------

export interface EditorState {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly block: BlockTag;
  readonly alignment: Alignment;
  readonly list: ListTag | null;
  readonly quote: boolean;
  readonly link: LinkValue | null;
  readonly canIndent: boolean;
  readonly inTable: boolean;
  /** The selection is one image and nothing else. */
  readonly onImage: boolean;
  readonly plainTable: boolean;
}

export const IDLE_STATE: EditorState = {
  bold: false, italic: false, underline: false, block: 'p', alignment: 'left', list: null,
  quote: false, link: null, canIndent: false, inTable: false, onImage: false,
  plainTable: false,
};

/** The one image a selection holds, or null. */
export function imageIn(range: Range): HTMLImageElement | null {
  if (range.startContainer !== range.endContainer || range.endOffset - range.startOffset !== 1) return null;
  const node = range.startContainer.childNodes[range.startOffset];
  return isElement(node ?? null) && (node as Element).tagName === 'IMG' ? (node as HTMLImageElement) : null;
}

export function readState(root: HTMLElement, range: Range): EditorState {
  let node: Node = range.startContainer;
  // A selection often starts at the very end of the text before it.
  if (!range.collapsed && isText(node) && range.startOffset === node.data.length) {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    walker.currentNode = node;
    const next = walker.nextNode();
    if (next && range.intersectsNode(next)) node = next;
  } else if (isElement(node) && node.childNodes[range.startOffset]) {
    node = node.childNodes[range.startOffset]!;
  }

  const block = closestBlock(node, root);
  const plain = closest(node, root, ['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE']);
  const anchor = closest(node, root, ['A']);
  const list = closest(node, root, LISTS);
  const align = block?.style.textAlign ?? '';
  return {
    bold: Boolean(closest(node, root, MARK_TAGS.bold)),
    italic: Boolean(closest(node, root, MARK_TAGS.italic)),
    underline: Boolean(closest(node, root, MARK_TAGS.underline)),
    block: (plain?.tagName.toLowerCase() ?? 'p') as BlockTag,
    alignment: (['center', 'right', 'justify'].includes(align) ? align : 'left') as Alignment,
    list: list ? (list.tagName.toLowerCase() as ListTag) : null,
    quote: Boolean(closest(node, root, ['BLOCKQUOTE'])),
    link: anchor
      ? {
          href: anchor.getAttribute('href') ?? '',
          newTab: anchor.getAttribute('target') === '_blank',
          title: anchor.getAttribute('title') ?? '',
        }
      : null,
    canIndent: canIndent(node, root),
    inTable: Boolean(cellOf(node, root)),
    onImage: imageIn(range) !== null,
    plainTable: isPlainTable(node, root),
  };
}
