/**
 * Core · media/xmp.ts
 * What a picture's XMP says about how to show it, without the rest.
 *
 * Most of it is notes: who, where, with what. But a picture with a brighter
 * version, a film or a whole room in it says here where that is and how to use
 * it. Those entries stay where they stand and spaces take the place of the
 * others, so no length in the file changes.
 * Layer: core (pure).
 */

import { onlyZeros } from './patches';

interface Attribute {
  readonly name: string;
  readonly value: string;
  readonly from: number;
  readonly to: number;
}

interface Tag {
  readonly name: string;
  readonly attributes: readonly Attribute[];
  readonly to: number;
  readonly closes: boolean;
  readonly alone: boolean;
}

/** What each of these may say; `null` for all of it. */
const SHOWS = new Map<string, RegExp | null>([
  ['http://ns.adobe.com/hdr-gain-map/1.0/', null],
  ['http://ns.apple.com/HDRGainMap/1.0/', null],
  ['http://ns.google.com/photos/1.0/container/', null],
  ['http://ns.google.com/photos/1.0/container/item/', null],
  ['http://ns.google.com/photos/1.0/camera/', /^(?:MotionPhoto|MicroVideo)/],
  ['http://ns.google.com/photos/1.0/panorama/', /^(?:ProjectionType|UsePanoramaViewer|Cropped|FullPano|Pose|Initial|LargestValid)/],
]);
/** What holds the entries together. */
const FRAME = new Set(['adobe:ns:meta/', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#']);
const DEPTH_MAX = 64;

const NAME_ENDS = new Set([' ', '\t', '\r', '\n', '/', '>', '=']);
const isSpace = (text: string, at: number) => ' \t\r\n'.includes(text[at] ?? 'x');

/** The tag that starts at `from`, or null when it is not one. */
function tagAt(text: string, from: number): Tag | null {
  let at = from + 1;
  const closes = text[at] === '/';
  if (closes) at += 1;
  const word = (): string => {
    const start = at;
    while (at < text.length && !NAME_ENDS.has(text[at]!)) at += 1;
    return text.slice(start, at);
  };
  const spaces = () => {
    while (isSpace(text, at)) at += 1;
  };
  const name = word();
  if (!name) return null;
  const attributes: Attribute[] = [];
  for (;;) {
    const before = at;
    spaces();
    if (text[at] === '>') return { name, attributes, to: at + 1, closes, alone: false };
    if (text[at] === '/' && text[at + 1] === '>') return { name, attributes, to: at + 2, closes, alone: true };
    if (at === before || closes) return null;
    const start = at;
    const attribute = word();
    spaces();
    if (!attribute || text[at] !== '=') return null;
    at += 1;
    spaces();
    const quote = text[at];
    const end = quote === '"' || quote === "'" ? text.indexOf(quote, at + 1) : -1;
    if (end < 0) return null;
    attributes.push({ name: attribute, value: text.slice(at + 1, end), from: start, to: end + 1 });
    at = end + 1;
  }
}

/**
 * The same bytes with only what shows the picture; `none` when it says nothing
 * of the kind, and null when it cannot be read.
 */
export function shownBy(packet: Buffer): Buffer | 'none' | null {
  // Written over by an earlier cleaning.
  if (onlyZeros(packet)) return 'none';
  const text = packet.toString('latin1');
  const spaces = new Map<string, string>();
  const allowed = (name: string): boolean => {
    const colon = name.indexOf(':');
    const space = spaces.get(name.slice(0, Math.max(0, colon)));
    if (space === undefined) return false;
    const only = SHOWS.get(space);
    return only === null || (only?.test(name.slice(colon + 1)) ?? false);
  };
  const frames = (name: string) => FRAME.has(spaces.get(name.slice(0, Math.max(0, name.indexOf(':')))) ?? '');

  const gone: { from: number; to: number }[] = [];
  const open: { readonly name: string; readonly from: number; readonly stays: boolean; readonly says: boolean }[] = [];
  let shows = false;
  let seen = false;
  for (let at = text.indexOf('<'); at >= 0; ) {
    if (text[at + 1] === '?') {
      const end = text.indexOf('?>', at);
      if (end < 0) return null;
      at = text.indexOf('<', end);
      continue;
    }
    const tag = tagAt(text, at);
    if (!tag) return null;
    seen = true;
    const parent = open.at(-1);
    if (tag.closes) {
      if (parent?.name !== tag.name) return null;
      open.pop();
      if (!parent.stays && (open.at(-1)?.stays ?? true)) gone.push({ from: parent.from, to: tag.to });
    } else {
      for (const { name, value } of tag.attributes) if (name.startsWith('xmlns:')) spaces.set(name.slice(6), value);
      const says = allowed(tag.name);
      const stays = (parent?.stays ?? true) && (says || frames(tag.name));
      if (stays) {
        if (says) shows = true;
        for (const { name, from, to } of tag.attributes) {
          if (allowed(name)) shows = true;
          else if (!name.startsWith('xmlns:') && name !== 'rdf:parseType') gone.push({ from, to });
        }
      } else if (tag.alone && (parent?.stays ?? true)) gone.push({ from: at, to: tag.to });
      if (!tag.alone) open.push({ name: tag.name, from: at, stays, says: says || (parent?.says ?? false) });
      if (open.length > DEPTH_MAX) return null;
    }
    // Words that stand in none of the entries that stay.
    const next = text.indexOf('<', tag.to);
    const inside = open.at(-1);
    if (inside?.stays && !inside.says) gone.push({ from: tag.to, to: next < 0 ? text.length : next });
    at = next;
  }
  if (!seen || open.length > 0) return null;
  if (!shows) return 'none';
  const out = Buffer.from(packet);
  for (const { from, to } of gone) out.fill(0x20, from, to);
  return out;
}
