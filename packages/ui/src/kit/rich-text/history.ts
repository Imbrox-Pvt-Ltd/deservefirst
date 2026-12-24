/**
 * UI · kit/rich-text/history.ts
 * Undo and redo.
 *
 * The browser keeps its own undo stack, and it stops being correct the moment a
 * script edits the document, which every toolbar button does. So the editor
 * keeps snapshots of itself: the markup, and where the selection was.
 * Layer: ui (DOM only, no React).
 */

interface Snapshot {
  readonly html: string;
  readonly start: readonly number[];
  readonly end: readonly number[];
}

/** Typing inside this window is one step; nobody wants to undo by the letter. */
const COALESCE_MS = 800;
const LIMIT = 100;

function pathTo(root: Node, node: Node, offset: number): number[] {
  const path = [offset];
  for (let at = node; at !== root && at.parentNode; at = at.parentNode) {
    path.unshift(Array.from(at.parentNode.childNodes).indexOf(at as ChildNode));
  }
  return path;
}

function resolve(root: Node, path: readonly number[]): [Node, number] {
  let node = root;
  for (const index of path.slice(0, -1)) {
    const next = node.childNodes[index];
    if (!next) return [node, node.childNodes.length];
    node = next;
  }
  const limit = node.nodeType === 3 ? (node as Text).data.length : node.childNodes.length;
  return [node, Math.min(path[path.length - 1] ?? 0, limit)];
}

export class EditHistory {
  private entries: Snapshot[] = [];
  private index = -1;
  private typing = false;
  private at = 0;

  get canUndo(): boolean {
    return this.index > 0;
  }
  get canRedo(): boolean {
    return this.index < this.entries.length - 1;
  }

  reset(root: HTMLElement): void {
    this.entries = [this.take(root, null)];
    this.index = 0;
    this.typing = false;
  }

  /** Records the document as it is now. Returns false when nothing changed. */
  record(root: HTMLElement, range: Range | null, typing: boolean): boolean {
    const next = this.take(root, range);
    if (this.entries[this.index]?.html === next.html) return false;
    const now = Date.now();
    this.entries.length = this.index + 1;
    if (typing && this.typing && this.index > 0 && now - this.at < COALESCE_MS) {
      this.entries[this.index] = next;
    } else {
      this.entries.push(next);
      if (this.entries.length > LIMIT) this.entries.shift();
      this.index = this.entries.length - 1;
    }
    this.typing = typing;
    this.at = now;
    return true;
  }

  /**
   * Notes where the caret stands just before an edit, so that undoing the edit
   * returns there and not to where the last one ended.
   */
  place(root: HTMLElement, range: Range): void {
    // Neighbouring texts are one once a snapshot is read back.
    root.normalize();
    if (this.entries[this.index]?.html === root.innerHTML) this.entries[this.index] = this.take(root, range);
  }

  /** Puts back the step before (-1) or after (1), and returns its selection. */
  move(root: HTMLElement, direction: -1 | 1): Range | null {
    const entry = this.entries[this.index + direction];
    if (!entry) return null;
    this.index += direction;
    this.typing = false;
    root.innerHTML = entry.html;
    const range = root.ownerDocument.createRange();
    range.setStart(...resolve(root, entry.start));
    range.setEnd(...resolve(root, entry.end));
    return range;
  }

  private take(root: HTMLElement, range: Range | null): Snapshot {
    return {
      html: root.innerHTML,
      start: range ? pathTo(root, range.startContainer, range.startOffset) : [0],
      end: range ? pathTo(root, range.endContainer, range.endOffset) : [0],
    };
  }
}
