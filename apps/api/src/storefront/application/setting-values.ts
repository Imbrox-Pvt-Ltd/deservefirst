/**
 * Storefront · application/setting-values.ts
 * What a theme is given for a setting that names a record or shows a field.
 *
 * A setting of kind `page` holds a handle, and a theme reads the page from it;
 * printed whole it is still the handle, as themes written before this expect.
 * A connected setting holds the name of a field, see `connected-settings`.
 *
 * What a field holds never decides how it is printed. The kind of the setting
 * does: a text is escaped, rich text is escaped or cleaned, an address is one
 * that can only be followed, and a field of another kind is not shown at all.
 * While there is nothing to show, the setting is what it was before.
 * Layer: application.
 */

import {
  fieldFits, fixedKey, isConnected, isTextSetting, LIST_SETTING_LIMIT, partsOfSetting, sanitiseRichText,
  settingOfFixedKey, sourcesIn, type SettingSource,
} from '@deservefirst/contracts';

import { ColorValue } from '../domain/color-value';
import type { NamedKind } from '../domain/entry-loaders';
import { safeUrl } from '../domain/safe-url';
import { tagOf, textOf } from '../engine/filters/metafield';
import { escapeHtml } from '../engine/markup';
import { SETTING_RECORDS, type SettingRecords } from './setting-records';

/** The same record, printing as its name when a theme prints it whole. */
const called = (record: object, name: string): object =>
  Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(record), toString: { value: () => name } });

type Values = Readonly<Record<string, unknown>>;

/** As much of a declared setting as this needs. The file was written by somebody else. */
export interface DeclaredSetting {
  readonly id: string;
  readonly type: string;
  readonly default?: unknown;
  readonly metaobject_type?: unknown;
  readonly limit?: unknown;
}

export function declaredSettings(settings: unknown): readonly DeclaredSetting[] {
  return (Array.isArray(settings) ? settings : []).filter(
    (one): one is DeclaredSetting =>
      typeof (one as DeclaredSetting | null)?.id === 'string' && typeof (one as DeclaredSetting).type === 'string',
  );
}

/** Kinds that name records, and what each names. */
const NAMES: Readonly<Record<string, NamedKind>> = {
  page: 'page',
  blog: 'blog',
  article: 'article',
  article_list: 'article',
  metaobject: 'entry',
  metaobject_list: 'entry',
};

/** Kinds that hold the address of a file, and what the file must be. */
const FILES: Readonly<Record<string, 'image' | 'video'>> = { image_picker: 'image', video: 'video' };
const isListSetting = (type: string): boolean => type.endsWith('_list');

const EMPTY = (type: string): unknown => (isListSetting(type) ? [] : '');

/**
 * The settings with every connected one put back to what it was before, which
 * is what it falls back to. Nothing downstream meets the name of a field.
 */
export function withoutConnections(declared: readonly DeclaredSetting[], stored: Values): Record<string, unknown> {
  const plain: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(stored)) if (settingOfFixedKey(key) === null) plain[key] = value;
  for (const setting of declared) {
    const { id, type } = setting;
    if (!isConnected(type, stored[id])) continue;
    const kept = stored[fixedKey(id)] ?? setting.default;
    plain[id] = kept === undefined || isConnected(type, kept) ? EMPTY(type) : kept;
  }
  return plain;
}

const isBlank = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

interface Field {
  readonly type: string;
  readonly value: unknown;
}

/** One step into something a theme may read, and never into what every object has. */
async function into(held: unknown, key: string): Promise<unknown> {
  const from = await held;
  if (from === null || typeof from !== 'object' || !Object.hasOwn(from, key)) return null;
  return (from as Record<string, unknown>)[key];
}

/** Everything the settings of one page need, and may read. */
export class SettingValues {
  private readonly records: SettingRecords | undefined;

  constructor(
    private readonly scope: Record<string, unknown>,
    /** Texts this render need not escape again. */
    private readonly escaped: Set<string>,
  ) {
    this.records = (scope as Record<symbol, unknown>)[SETTING_RECORDS] as SettingRecords | undefined;
  }

  /** `plain` with records in place of names, and fields in place of theirs. */
  async over(
    declared: readonly DeclaredSetting[],
    stored: Values,
    plain: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    if (!this.records) return plain;
    const read = await Promise.all(
      declared.map(async (setting): Promise<readonly [string, unknown] | null> => {
        const { id, type } = setting;
        if (isConnected(type, stored[id])) {
          const shown = await this.shown(setting, stored[id] as string);
          if (!isBlank(shown)) return [id, shown];
        }
        if (!Object.hasOwn(plain, id)) return null;
        if (Object.hasOwn(FILES, type)) return [id, await this.file(FILES[type]!, plain[id])];
        return Object.hasOwn(NAMES, type) ? [id, await this.record(setting, plain[id])] : null;
      }),
    );
    return { ...plain, ...Object.fromEntries(read.filter((one) => one !== null)) };
  }

  /** Of the theme's own settings, those that hold a file. */
  async files(declared: readonly DeclaredSetting[], values: Values): Promise<Record<string, unknown>> {
    if (!this.records) return {};
    const held = declared.filter(({ id, type }) => Object.hasOwn(FILES, type) && Object.hasOwn(values, id));
    return Object.fromEntries(
      await Promise.all(held.map(async ({ id, type }) => [id, await this.file(FILES[type]!, values[id])] as const)),
    );
  }

  /**
   * The picture or the video at an address, when it is one of this store's own:
   * a theme then has its size and its alternative text. Any other address is
   * left as it was typed, and a file that was deleted is as if none was chosen.
   */
  private async file(kind: 'image' | 'video', value: unknown): Promise<unknown> {
    const id = typeof value === 'string' ? this.records!.fileAt(value) : null;
    if (!id) return value;
    const file = await this.records!.file(id, kind);
    return file ? called(file.drop, file.src) : '';
  }

  /** What a setting names. A name nobody holds is as if nothing was chosen. */
  private async record(setting: DeclaredSetting, value: unknown): Promise<unknown> {
    const { type } = setting;
    const kind = NAMES[type]!;
    const one = async (name: unknown): Promise<unknown> => {
      if (typeof name !== 'string' || name.trim() === '') return null;
      const handle = name.trim();
      const key = kind === 'entry' ? `${String(setting.metaobject_type ?? '')}/${handle}` : handle;
      const drop = await this.records!.named(kind, key);
      return drop && typeof drop === 'object' ? called(drop, handle) : null;
    };
    if (!isListSetting(type)) return (await one(value)) ?? '';
    const names = Array.isArray(value) ? value.slice(0, mostIn(setting)) : [];
    return (await Promise.all(names.map(one))).filter((drop) => drop !== null);
  }

  private async field(source: SettingSource): Promise<Field | null> {
    switch (source.from) {
      case 'attribute': {
        const value = await into(this.scope[source.record], source.name);
        return { type: source.kind === 'rich_text' ? 'rich_text_field' : source.kind, value };
      }
      case 'record': {
        const fields = await into(into(this.scope[source.record], 'metafields'), source.namespace);
        return this.asField(await into(fields, source.key));
      }
      case 'entry':
        return this.asField(await into(this.scope.metaobject, source.key));
      case 'named': {
        const entry = await this.records!.named('entry', `${source.type}/${source.handle}`);
        return this.asField(await into(entry, source.key));
      }
    }
  }

  private async asField(drop: unknown): Promise<Field | null> {
    if (drop === null || typeof drop !== 'object' || !('type' in drop) || !('value' in drop)) return null;
    return { type: String(drop.type), value: await drop.value };
  }

  private async shown(setting: DeclaredSetting, stored: string): Promise<unknown> {
    if (isTextSetting(setting.type)) return this.words(setting.type, stored);
    const [source, ...more] = sourcesIn(stored);
    const field = source && more.length === 0 ? await this.field(source) : null;
    return field && fieldFits(setting.type, field.type) ? this.single(setting, field.value) : null;
  }

  private async single(setting: DeclaredSetting, value: unknown): Promise<unknown> {
    if (isBlank(value)) return null;
    switch (setting.type) {
      case 'url':
        return address(value);
      case 'color':
        return ColorValue.from(String(value));
      case 'image_picker': {
        const src = (value as { src?: unknown }).src;
        return typeof src === 'string' && src !== '' ? called(value as object, src) : null;
      }
      case 'video': {
        const file = await this.records!.file(String((value as { id?: unknown }).id ?? ''), 'video');
        return file ? called(file.drop, file.src) : null;
      }
      case 'page':
      case 'blog':
        return called(value as object, String((value as { handle?: unknown }).handle ?? ''));
      case 'article':
        return called(value as object, await nameOfPost(value));
      case 'article_list':
        return (await Promise.all([...(value as Iterable<object>)].map(async (one) => called(one, await nameOfPost(one)))))
          .slice(0, mostIn(setting));
      default: {
        const entries = (Array.isArray(value) ? [...value] : [value]) as { system?: { type?: unknown; handle?: unknown } }[];
        const own = entries
          .filter(({ system }) => system?.type === setting.metaobject_type)
          .map((entry) => called(entry, String(entry.system?.handle)));
        return isListSetting(setting.type) ? own.slice(0, mostIn(setting)) : (own[0] ?? null);
      }
    }
  }

  /** Words with fields among them. Null when no field has anything to say. */
  private async words(type: string, stored: string): Promise<string | null> {
    const parts = partsOfSetting(stored);
    const alone = parts.length === 1;
    let said = false;
    const printed = await Promise.all(
      parts.map(async (part) => {
        if (typeof part === 'string') return type === 'text' ? escapeHtml(part) : part;
        const field = await this.field(part);
        if (!field || !fieldFits(type, field.type)) return '';
        const words = await this.print(type, field, alone);
        said ||= words !== '';
        return words;
      }),
    );
    if (!said) return null;
    const text = printed.join('');
    if (type !== 'text') return sanitiseRichText(text, 'staffContent').html;
    this.escaped.add(text);
    return text;
  }

  private async print(setting: string, { type, value }: Field, alone: boolean): Promise<string> {
    if (isBlank(value)) return '';
    const kind = type.replace(/^list\./, '');
    const dated = kind === 'date' || kind === 'date_time';
    const field = dated ? { type: 'single_line_text', value: this.dates(kind, value) } : { type, value };
    const listed = Array.isArray(value) && alone && setting === 'richtext' && !dated;
    const markup = listed || (setting !== 'text' && /^(link|rich_text|multi_line_text)(_field)?$/.test(kind));
    // Lines are paragraphs here, because a setting's text is made of them.
    if (kind.startsWith('multi_line_text') && !listed) {
      return String(value).split('\n').map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    }
    if (markup) return tagOf(field, { locale: this.records!.language });
    const words = escapeHtml(textOf(field));
    return setting === 'richtext' && alone && words !== '' ? `<p>${words}</p>` : words;
  }

  /** A day, or a day and an hour, as somebody reading in this language writes it. */
  private dates(kind: string, value: unknown): string {
    const one = (written: unknown): string => {
      const text = String(written);
      // The hour is on the store's clock already, so it is read as it is written.
      const wall = new Date(`${text.slice(0, kind === 'date' ? 10 : 16)}${kind === 'date' ? 'T00:00' : ''}Z`);
      if (Number.isNaN(wall.getTime())) return text;
      const style = kind === 'date' ? ({ dateStyle: 'long' } as const) : ({ dateStyle: 'long', timeStyle: 'short' } as const);
      return new Intl.DateTimeFormat(this.records!.language, { ...style, timeZone: 'UTC' }).format(wall);
    };
    return Array.isArray(value) ? value.map(one).join(', ') : one(value);
  }
}

function mostIn({ limit }: DeclaredSetting): number {
  return typeof limit === 'number' && limit >= 1 ? Math.min(limit, LIST_SETTING_LIMIT) : LIST_SETTING_LIMIT;
}

/** An address that is one in any quotes, escaped or not. */
function address(value: unknown): string {
  return safeUrl(String(value)).replace(/["'<>`\\\s]/g, (char) => encodeURIComponent(char).replace("'", '%27'));
}

/** A post is found again by its blog and itself, which is what its address ends with. */
async function nameOfPost(post: unknown): Promise<string> {
  const { handle, url } = post as { handle?: unknown; url?: unknown };
  return /\/blogs\/([^/]+\/[^/]+)$/.exec(String(await url))?.[1] ?? String(handle ?? '');
}
