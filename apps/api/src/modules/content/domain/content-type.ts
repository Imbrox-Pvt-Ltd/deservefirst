/**
 * Content · domain/content-type.ts
 * What a content type switches on, and what its entries share with a post:
 * when readers see one, and who may decide that.
 * Layer: domain (pure).
 */

import {
  CONTENT_TYPE_LIMITS,
  isContentTypeAddress,
  isEntryOrder,
  stripTags,
  type ContentTypeSettings,
} from '@deservefirst/contracts';

import { cleanTemplateSuffix } from './blog-post-input';
import {
  ContentInvariantError,
  entryDisplayName,
  type ContentRefusal,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type MetaobjectFieldDefinition,
} from './content';

const SWITCHES = ['hasPages', 'onStorefront', 'translatable'] as const;
const TEXTS = ['address', 'listTitle', 'listTemplateSuffix', 'seoTitleKey', 'seoDescriptionKey', 'thumbnailKey'] as const;
const KEYS = ['seoTitleKey', 'seoDescriptionKey', 'thumbnailKey'] as const;
/** What one line of text may hold in its column. */
const LINE = 255;

const refused = (field: string, reason: ContentRefusal, params?: Record<string, string>) =>
  new ContentInvariantError(`settings.${field}`, 'is not something this can be', reason, params);

/** Only the settings that were sent. One this platform does not have is refused by name. */
export function settingsFrom(sent: unknown): Partial<ContentTypeSettings> | undefined {
  if (sent === undefined) return undefined;
  if (!sent || typeof sent !== 'object' || Array.isArray(sent)) {
    throw new ContentInvariantError('settings', 'must be an object', 'content.error.setting', { setting: 'settings' });
  }
  const settings: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(sent)) {
    const isSwitch = (SWITCHES as readonly string[]).includes(name);
    const isText = (TEXTS as readonly string[]).includes(name);
    const fits = isSwitch
      ? typeof value === 'boolean'
      : isText
        ? value === null || (typeof value === 'string' && value.length <= LINE)
        : name === 'order' && isEntryOrder(value);
    if (!fits) throw refused(name, 'content.error.setting', { setting: name });
    settings[name] = isText && typeof value === 'string' ? value.trim() || null : value;
  }
  if (typeof settings.listTemplateSuffix === 'string') {
    settings.listTemplateSuffix = cleanTemplateSuffix(settings.listTemplateSuffix);
  }
  return settings as Partial<ContentTypeSettings>;
}

const SEO_KINDS = ['single_line_text', 'multi_line_text', 'rich_text'];

export function assertSettingsValid({ settings, fields }: Pick<MetaobjectDefinition, 'settings' | 'fields'>): void {
  if (settings.address !== null && !isContentTypeAddress(settings.address)) {
    throw refused('address', 'content.error.typeAddress', { max: String(CONTENT_TYPE_LIMITS.address) });
  }
  if (settings.hasPages && settings.address === null) throw refused('address', 'content.error.typeAddressMissing');
  for (const name of KEYS) {
    const key = settings[name];
    if (key === null) continue;
    const kinds = name === 'thumbnailKey' ? ['file_reference'] : SEO_KINDS;
    if (!fields.some((field) => field.key === key && kinds.includes(field.type))) {
      throw refused(name, 'content.error.settingField', { key });
    }
  }
}

/** A field taken off a type can no longer picture its entries or describe them. */
export function settingsWithout(settings: ContentTypeSettings, gone: readonly MetaobjectFieldDefinition[]): ContentTypeSettings {
  const kept = (key: string | null) => (gone.some((field) => field.key === key) ? null : key);
  return {
    ...settings,
    seoTitleKey: kept(settings.seoTitleKey),
    seoDescriptionKey: kept(settings.seoDescriptionKey),
    thumbnailKey: kept(settings.thumbnailKey),
  };
}

// --- entries ------------------------------------------------------------------

export interface EntryVisibility {
  readonly status?: MetaobjectEntry['status'];
  readonly publishedAt?: Date | null;
}

/** `published` with a date still to come is scheduled. One from before dates were kept has none. */
export const isEntryLive = (entry: Pick<MetaobjectEntry, 'status' | 'publishedAt'>, now: Date): boolean =>
  entry.status === 'published' && (entry.publishedAt === null || entry.publishedAt.getTime() <= now.getTime());

/** Settles status and date together, by the rule a post follows. */
export function withEntryVisibility(
  entry: MetaobjectEntry,
  patch: EntryVisibility,
  before: MetaobjectEntry | null,
  now: Date,
): MetaobjectEntry {
  const status = patch.status ?? entry.status;
  let publishedAt = patch.publishedAt === undefined ? entry.publishedAt : patch.publishedAt;
  const publishes = status === 'published' && (before?.status !== 'published' || patch.publishedAt === null);
  if (publishes && publishedAt === null) publishedAt = now;
  // Kept, a date still to come would turn the next Publish into a silent schedule.
  if (status === 'draft' && patch.publishedAt === undefined && publishedAt && publishedAt.getTime() > now.getTime()) {
    publishedAt = null;
  }
  const settled = { ...entry, status, publishedAt };
  if (!isEntryLive(settled, now)) return { ...settled, announcedAt: null };
  return before && isEntryLive(before, now) ? settled : { ...settled, announcedAt: now };
}

/** Whether readers would see it differently, or at another time. */
export const movesVisibility = (before: Pick<MetaobjectEntry, 'status' | 'publishedAt'>, after: MetaobjectEntry): boolean =>
  before.status !== after.status ||
  (after.status === 'published' && before.publishedAt?.getTime() !== after.publishedAt?.getTime());

/** The kinds of field that hold words, which are searched and translated. */
export const holdsWords = (type: string): boolean => SEO_KINDS.includes(type);

/** The name and the words of an entry, kept beside its values so lists can sort and search. */
export function withEntryText(definition: MetaobjectDefinition, entry: MetaobjectEntry): MetaobjectEntry {
  const words = definition.fields
    .filter(({ type }) => holdsWords(type))
    .map(({ key, type }) => {
      const value = entry.values[key];
      return typeof value !== 'string' ? '' : type === 'rich_text' ? stripTags(value, ' ') : value;
    });
  return {
    ...entry,
    displayName: [...entryDisplayName(definition, entry)].slice(0, LINE).join(''),
    searchText: words.join(' ').replace(/\s+/g, ' ').trim() || null,
  };
}
