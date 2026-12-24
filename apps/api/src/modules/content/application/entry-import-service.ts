/**
 * Content · application/entry-import-service.ts
 * Entries from a file: a preview, the import once it is confirmed, and its undoing.
 *
 * Nothing here decides what an entry may be. Every row is saved by the service
 * the form saves with, by the rights of whoever confirmed it, and the preview
 * asks that service the same question without saving.
 *
 * The work goes on after the request that began it. Whoever takes an import up
 * changes its version, and again with every batch, so two never carry on with
 * one: the slower finds the version moved and stops. What a row did is written
 * down before the row is saved, so one taken up again after a crash neither
 * makes an entry twice nor loses what undoing needs.
 * Layer: application.
 */

import { isDeepStrictEqual } from 'node:util';

import {
  ENTRY_IMPORT_LIMITS, bytesIn, fieldColumn, referencesIn, type ContentImportState, type EntryExportDto, type EntryImportDto, type ImportProblemDto,
} from '@deservefirst/contracts';

import { LiveContentError, mayPublish } from '../../../core/entity-toolkit';
import {
  ContentInvariantError, csvHeader, csvRow, movesVisibility, namesIn, problemOf, shownValues, withIds,
  type ContentRefusal, type CsvRow, type EntryVisibility, type MetaobjectDefinition, type MetaobjectEntry,
} from '../domain';
import { publishNotAllowed } from './blog-post-service';
import type { FieldReader } from './custom-field-values';
import type {
  EntryBefore, EntryFileNames, EntryImport, ImportCounts, ImportedRow, ImportRights, ImportStore, OpenEntryFile,
} from './entry-import-ports';
import type { EntryActor } from './entry-live';
import type { MetaobjectService } from './index';

const WORKING: readonly ContentImportState[] = ['queued', 'running', 'undoing'];
const UNDOABLE: readonly ContentImportState[] = ['done', 'cancelled', 'failed'];
/** What a screen is given. How many rows there are is counted apart. */
const PROBLEMS_KEPT = 200;
/** Untouched this long, it was left by a process that ended. */
const LEFT_AFTER_MS = 2 * 60_000;
const TRIES = 3;
const BATCH = 50;
const DAY_MS = 86_400_000;
export const UNDO_DAYS = 30;

const NONE: ImportCounts = { created: 0, updated: 0, unchanged: 0, failed: 0, heldAsDrafts: 0 };
const breath = () => new Promise<void>((resolve) => setImmediate(resolve));
const refusal = (reason: ContentRefusal, detail: string, params: Record<string, string | number> = {}) =>
  new ContentInvariantError('import', detail, reason, params);

export interface ImportEnvironment {
  readonly now: () => Date;
  readonly newId: () => string;
  readonly slugify: (text: string) => string;
  /** The clock a date without an offset is on. */
  readonly timeZone: () => Promise<string>;
  /** Which of these a field of the type already holds, and in which entry. Empty for one that may repeat. */
  readonly taken: (definitionId: string, key: string, values: readonly string[]) => Promise<ReadonlyMap<string, string>>;
  /** Whatever is written meanwhile clears kept pages once, at the end. */
  readonly clearOnce: <T>(work: () => Promise<T>) => Promise<T>;
  readonly nameOf: (userId: string) => Promise<string | null>;
  /** What somebody may do in the open store now. */
  readonly mayNow: (userId: string) => Promise<ImportRights & { readonly write: boolean }>;
}

/** Somebody else has it now, or it was stopped. */
class NoLongerOurs extends Error {}

type Service = Pick<
  MetaobjectService,
  'getDefinition' | 'findEntries' | 'entriesAt' | 'listEntries' | 'createEntry' | 'updateEntry' | 'deleteEntry' | 'assertMayChange' | 'isLive'
>;

/** The row that first holds each value, by its field. */
type SeenValues = Map<string, number>;

interface Tally {
  counts: { -readonly [name in keyof ImportCounts]: number };
  problems: ImportProblemDto[];
}

/** A row with everything looked up that it names. */
interface PlannedRow {
  readonly from: CsvRow;
  readonly entry: MetaobjectEntry | null;
  readonly handle: string;
  readonly values: Record<string, unknown>;
  readonly visibility: EntryVisibility;
  readonly heldAsDraft: boolean;
  readonly problems: readonly ImportProblemDto[];
}

export class EntryImportService {
  /** One at a time in a process, whichever store it is for: each has a file in memory. */
  private turn: Promise<void> = Promise.resolve();

  constructor(
    private readonly store: ImportStore,
    private readonly entries: Service,
    private readonly names: EntryFileNames,
    private readonly open: OpenEntryFile,
    private readonly env: ImportEnvironment,
  ) {}

  // --- asked for ---------------------------------------------------------------

  async start(definitionId: string, input: { csv: string; fileName: string }, actor: EntryActor): Promise<EntryImportDto> {
    await this.entries.getDefinition(definitionId);
    if (input.csv.trim() === '') throw refusal('entryImport.error.empty', 'the file is empty');
    if (bytesIn(input.csv) > ENTRY_IMPORT_LIMITS.bytes) {
      throw refusal('entryImport.error.tooLong', 'the file is too long', { max: 1 });
    }
    const now = this.env.now();
    await this.store.tidy(new Date(now.getTime() - UNDO_DAYS * DAY_MS), new Date(now.getTime() - DAY_MS));
    await this.assertNoneWorking();
    const entry: EntryImport = {
      ...NONE,
      id: this.env.newId(),
      definitionId,
      fileName: input.fileName.trim().slice(0, 255) || 'entries.csv',
      state: 'preview',
      total: null,
      ignored: [],
      row: 0,
      problems: [],
      rights: rightsOf(actor),
      tries: 0,
      userId: actor.userId,
      userName: actor.userId ? await this.env.nameOf(actor.userId) : null,
      createdAt: now,
      finishedAt: null,
      version: 1,
    };
    await this.store.create(entry, input.csv);
    void this.carryOn(entry);
    return importDto(entry);
  }

  async get(id: string): Promise<EntryImportDto> {
    return importDto(await this.found(id));
  }

  async recent(definitionId: string): Promise<readonly EntryImportDto[]> {
    await this.entries.getDefinition(definitionId);
    return (await this.store.recent(definitionId)).map(importDto);
  }

  async confirm(id: string, version: number, actor: EntryActor): Promise<EntryImportDto> {
    const entry = await this.found(id);
    if (entry.state !== 'preview' || entry.total === null) throw changed();
    await this.assertNoneWorking();
    return this.moved(
      await this.store.change({ ...entry, version }, {
        ...NONE,
        state: 'queued',
        row: 0,
        problems: [],
        tries: 0,
        confirmedAt: this.env.now(),
        // No more than the preview was made with: it said what would stay a draft.
        rights: both(entry.rights, rightsOf(actor)),
        userId: actor.userId,
        userName: actor.userId ? await this.env.nameOf(actor.userId) : null,
      }),
    );
  }

  /** What was imported stays, and can be undone. */
  async cancel(id: string): Promise<EntryImportDto> {
    // Tried again, because each batch of a running one moves its version.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const entry = await this.found(id);
      if (!['preview', 'queued', 'running'].includes(entry.state)) throw changed();
      const busy = entry.state === 'running';
      const next = await this.store.change(entry, { state: 'cancelled', ...(busy ? {} : { source: null, finishedAt: this.env.now() }) });
      if (next) return importDto(next);
    }
    throw changed();
  }

  /** All of it or none: refused while any of its entries has been changed since. */
  async undo(id: string, actor: EntryActor): Promise<EntryImportDto> {
    const entry = await this.found(id);
    if (!UNDOABLE.includes(entry.state) || entry.finishedAt === null) throw changed();
    await this.assertNoneWorking();
    const rows = await this.store.rows(id);
    if (rows.length === 0) throw refusal('entryImport.error.nothingToUndo', 'nothing of it can be undone');

    let touched = 0;
    for (let at = 0; at < rows.length; at += BATCH) {
      const some = rows.slice(at, at + BATCH);
      const now = new Map((await this.entries.findEntries(some.map(({ entryId }) => entryId))).map((one) => [one.id, one]));
      for (const row of some) {
        const current = now.get(row.entryId);
        if (!current || current.version !== row.entryVersion) touched += 1;
        else this.entries.assertMayChange(current, actor);
        if (current && !mayPublish(actor) && row.action === 'updated') {
          const before = await this.store.before(id, row.row);
          if (before && movesVisibility(current, { ...current, ...before })) throw publishNotAllowed();
        }
      }
    }
    if (touched > 0) throw refusal('entryImport.error.changedSince', `${touched} of its entries were changed since`, { count: touched });
    return this.moved(await this.store.change(entry, { state: 'undoing', finishedAt: null, tries: 0, problems: [], userId: actor.userId, rights: rightsOf(actor) }));
  }

  async export(page: Awaited<ReturnType<Service['listEntries']>>, first: boolean, reader: FieldReader): Promise<EntryExportDto> {
    const { definition, entries } = page;
    const references = entries.nodes.flatMap((entry) => definition.fields.flatMap((field) => [...referencesIn(field.type, entry.values[field.key])]));
    const names = await this.names.of(references, reader);
    return {
      csv: [...(first ? [csvHeader(definition)] : []), ...entries.nodes.map((entry) => csvRow(definition, entry, names))]
        .map((line) => `${line}\r\n`)
        .join(''),
      after: entries.pageInfo.hasNextPage ? entries.pageInfo.endCursor : null,
    };
  }

  async columns(definitionId: string): Promise<string> {
    return `${csvHeader(await this.entries.getDefinition(definitionId))}\r\n`;
  }

  /** Imports of the open store whose process ended before they did. */
  async resume(): Promise<number> {
    const left = await this.store.left(new Date(this.env.now().getTime() - LEFT_AFTER_MS));
    for (const entry of left) await this.carryOn(entry);
    return left.length;
  }

  // --- the work ------------------------------------------------------------------

  private carryOn(entry: EntryImport): Promise<void> {
    this.turn = this.turn.then(() => this.work(entry)).catch((error: unknown) => {
      console.error(`[content] import ${entry.id} stopped; it is taken up again in a few minutes:`, error);
    });
    return this.turn;
  }

  private async work(waiting: EntryImport): Promise<void> {
    const stopped = waiting.state === 'cancelled';
    if (!stopped && waiting.tries >= TRIES) {
      await this.store.change(waiting, { state: 'failed', source: null, finishedAt: this.env.now(), total: waiting.total ?? 0, problems: [problemOf(1, null, null)] });
      return;
    }
    // Asked again, because a right may have been taken away since the request.
    const now = stopped || waiting.userId === null ? null : await this.env.mayNow(waiting.userId);
    if (now?.write === false) {
      await this.store.change(waiting, {
        state: 'failed', source: null, finishedAt: this.env.now(), total: waiting.total ?? 0,
        problems: [problemOf(1, null, refusal('entryImport.error.notAllowed', 'whoever started it may not write entries any more'))],
      });
      return;
    }
    const entry = await this.store.change(waiting, {
      tries: waiting.tries + 1,
      ...(now ? { rights: both(waiting.rights, now) } : {}),
      ...(waiting.state === 'queued' ? { state: 'running' } : {}),
    });
    if (!entry) return;
    try {
      if (stopped) await this.store.change(entry, { source: null, finishedAt: this.env.now() });
      else if (entry.state === 'preview') await this.preview(entry);
      else if (entry.state === 'running') await this.run(entry);
      else if (entry.state === 'undoing') await this.undoing(entry);
    } catch (error) {
      if (!(error instanceof NoLongerOurs)) throw error;
      const now = await this.store.find(entry.id);
      // Stopped by somebody, and this was the last batch.
      if (now?.state === 'cancelled' && now.finishedAt === null) await this.store.change(now, { source: null, finishedAt: this.env.now() });
    }
  }

  private async preview(entry: EntryImport): Promise<void> {
    const definition = await this.entries.getDefinition(entry.definitionId);
    const tally: Tally = { counts: { ...NONE }, problems: [] };
    const seen: SeenValues = new Map();
    let current = entry;
    try {
      await this.eachBatch(entry, definition, 0, async (rows, file) => {
        const plans = await this.plan(definition, rows, entry.rights);
        const repeated = await this.repeated(definition, plans, seen);
        for (const planned of plans) {
          const outcome = planned.problems.length > 0 ? null : repeated.get(planned.from.row) ?? (await this.tried(definition, planned, entry));
          this.count(tally, planned, outcome);
        }
        // Said again each time, so that nobody takes it for one left behind.
        current = await this.kept(current, { ignored: file.ignored });
      }, async (file) => {
        await this.kept(current, { ...tally.counts, problems: tally.problems, ignored: file.ignored, total: file.total, tries: 0 });
      });
    } catch (error) {
      if (!(error instanceof ContentInvariantError)) throw error;
      // The file as a whole: no names in its first row, or too many rows.
      await this.kept(current, { state: 'failed', source: null, finishedAt: this.env.now(), total: 0, problems: [problemOf(1, null, error)] });
    }
  }

  private async run(entry: EntryImport): Promise<void> {
    const definition = await this.entries.getDefinition(entry.definitionId);
    const written = new Map((await this.store.rows(entry.id)).map((row) => [row.row, row]));
    const ours = new Set([...written.values()].map(({ entryId }) => entryId));
    const { created, updated, unchanged, failed, heldAsDrafts } = entry;
    const tally: Tally = { counts: { created, updated, unchanged, failed, heldAsDrafts }, problems: [...entry.problems] };
    let current = entry;

    await this.eachBatch(entry, definition, entry.row, async (rows) => {
      await this.env.clearOnce(async () => {
        for (const planned of await this.plan(definition, rows, entry.rights, ours)) {
          const outcome = await this.importRow(definition, planned, entry, written.get(planned.from.row) ?? null, ours);
          if (outcome === 'created' || outcome === 'updated') tally.counts[outcome] += 1;
          else this.count(tally, planned, outcome);
          await breath();
        }
      });
      current = await this.kept(current, { ...tally.counts, problems: tally.problems, row: rows.at(-1)!.row, tries: 0 });
    }, async () => {
      await this.kept(current, { state: 'done', source: null, finishedAt: this.env.now() });
    });
  }

  /** The last first, so that a value which may not repeat is free again when it is put back. */
  private async undoing(entry: EntryImport): Promise<void> {
    const rows = [...(await this.store.rows(entry.id))].sort((a, b) => b.row - a.row);
    const problems = [...entry.problems];
    let current = entry;
    for (let at = 0; at < rows.length; at += BATCH) {
      await this.env.clearOnce(async () => {
        for (const row of rows.slice(at, at + BATCH)) {
          if (!(await this.putBack(entry, row)) && problems.length < PROBLEMS_KEPT) {
            problems.push(problemOf(row.row, null, refusal('entryImport.error.changedMeanwhile', 'was changed while the import was being undone')));
          }
          await this.store.forget(entry.id, row.row);
          await breath();
        }
      });
      current = await this.kept(current, { problems, tries: 0 });
    }
    await this.kept(current, { state: 'undone', finishedAt: this.env.now() });
  }

  /** Whether the entry is as it was before. */
  private async putBack(entry: EntryImport, row: ImportedRow): Promise<boolean> {
    const [current] = await this.entries.findEntries([row.entryId]);
    if (row.action === 'created') {
      if (!current) return true;
      if (current.version !== row.entryVersion) return false;
      await this.entries.deleteEntry(current.id, actorFor(entry));
      return true;
    }
    const before = await this.store.before(entry.id, row.row);
    if (!current || !before) return false;
    if (isDeepStrictEqual(entryBefore(current), { ...before, version: current.version })) return true;
    if (current.version !== row.entryVersion) return false;
    const { values, status, publishedAt, templateSuffix } = before;
    await this.entries.updateEntry(current.id, current.version, { values, status, publishedAt, templateSuffix, restoring: true }, actorFor(entry));
    return true;
  }

  // --- one row -------------------------------------------------------------------

  /** Finds everything a batch of rows names, in as few questions as there are kinds of thing. */
  private async plan(
    definition: MetaobjectDefinition,
    rows: readonly CsvRow[],
    rights: EntryImport['rights'],
    ours: ReadonlySet<string> = new Set(),
  ): Promise<readonly PlannedRow[]> {
    const handles = rows.map(({ handle }) => (handle === '' ? '' : this.env.slugify(handle)));
    const [found, existing] = await Promise.all([
      this.names.find(namesIn(definition.fields, rows), readerFor(rights)),
      this.entries.entriesAt(definition.id, [...new Set(handles.filter((handle) => handle !== ''))]),
    ]);
    const at = new Map(existing.map((entry) => [entry.handle, entry]));

    return rows.map((from, index) => {
      const problems = [...from.problems];
      const handle = handles[index]!;
      if (from.handle !== '' && handle === '') {
        problems.push(problemOf(from.row, 'handle', new ContentInvariantError('handle', 'needs letters or digits', 'content.error.entryHandle')));
      }
      const here = at.get(handle);
      // One this import made is another row's, and its handle was chosen here.
      const entry = here && !ours.has(here.id) ? here : null;

      const values: Record<string, unknown> = entry ? shownValues(definition, entry.values) : {};
      for (const field of definition.fields) {
        if (!(field.key in from.values)) continue;
        let several = false;
        const { value, missing } = withIds(field, from.values[field.key], (name) => {
          const one = found(name);
          if (one === 'several') several = true;
          return one === null || one === 'several' ? null : one.id;
        });
        if (missing !== null) {
          problems.push(problemOf(from.row, fieldColumn(field.key), several
            ? refusal('entryImport.error.nameTwice', `several are called "${missing}"`, { name: missing.slice(0, 200) })
            : refusal('entryImport.error.nameUnknown', `nothing here is called "${missing}"`, { name: missing.slice(0, 200) })));
        }
        if (value === null) delete values[field.key];
        else values[field.key] = value;
      }

      const heldAsDraft = entry === null && from.status === 'published' && !rights.publish;
      const publishedAt = from.publishAt === null || heldAsDraft ? {} : { publishedAt: new Date(from.publishAt) };
      return {
        from,
        entry,
        handle,
        values,
        problems,
        heldAsDraft,
        visibility: heldAsDraft ? { status: 'draft' } : { ...(from.status === null ? {} : { status: from.status }), ...publishedAt },
      };
    });
  }

  /**
   * Values that may exist only once, and do already: in another entry, or in a row before.
   *
   * For the preview alone. The save asks again, and what it finds then decides.
   */
  private async repeated(definition: MetaobjectDefinition, plans: readonly PlannedRow[], seen: SeenValues): Promise<ReadonlyMap<number, ImportProblemDto>> {
    const problems = new Map<number, ImportProblemDto>();
    for (const { key, name } of definition.fields.filter(({ uniqueValues }) => uniqueValues === true)) {
      const held = plans.flatMap((plan) => {
        const text = String(plan.values[key] ?? '').normalize('NFC').trim();
        return text === '' || plan.problems.length > 0 ? [] : [{ row: plan.from.row, entry: plan.entry, text }];
      });
      const taken = await this.env.taken(definition.id, key, held.map(({ text }) => text));
      const holders = new Map((await this.entries.findEntries([...new Set(taken.values())])).map((one) => [one.id, one]));
      for (const { row, entry, text } of held) {
        const earlier = seen.get(`${key} ${text}`);
        const holder = holders.get(taken.get(text) ?? '');
        const say = (error: ContentInvariantError) => problems.set(row, problemOf(row, fieldColumn(key), error));
        if (holder && holder.id !== entry?.id) {
          say(refusal('content.error.valueTaken', 'another entry has this value', { field: name, name: holder.displayName ?? holder.handle }));
        } else if (earlier !== undefined) {
          say(refusal('entryImport.error.valueTwice', `row ${earlier} has the same value`, { row: earlier }));
        } else seen.set(`${key} ${text}`, row);
      }
    }
    return problems;
  }

  private async save(definition: MetaobjectDefinition, planned: PlannedRow, by: EntryActor, how: { id?: string; checkOnly?: true }): Promise<MetaobjectEntry> {
    const { entry, values, visibility, from: { template } } = planned;
    const what = { values, checked: true as const, ...visibility, ...(template === undefined ? {} : { templateSuffix: template }), ...how };
    return entry
      ? this.entries.updateEntry(entry.id, entry.version, what, by)
      : this.entries.createEntry({ definitionId: definition.id, ...(planned.handle === '' ? {} : { handle: planned.handle }), ...what }, by);
  }

  /** What saving it would come to, without saving it. */
  private async tried(definition: MetaobjectDefinition, planned: PlannedRow, entry: EntryImport): Promise<Outcome> {
    try {
      const next = await this.save(definition, planned, actorFor(entry), { checkOnly: true });
      return planned.entry === null ? 'created' : sameEntry(planned.entry, next) ? 'unchanged' : 'updated';
    } catch (error) {
      // A row that would change nothing is no mistake, whoever sent it.
      if (error instanceof LiveContentError && planned.entry) {
        const next = await this.save(definition, planned, { ...actorFor(entry), canPublish: true }, { checkOnly: true }).catch(() => null);
        if (next && sameEntry(planned.entry, next)) return 'unchanged';
      }
      return problemOf(planned.from.row, columnOf(error), error);
    }
  }

  private async importRow(
    definition: MetaobjectDefinition,
    planned: PlannedRow,
    entry: EntryImport,
    earlier: ImportedRow | null,
    ours: Set<string>,
  ): Promise<Outcome | null> {
    const { row } = planned.from;
    if (earlier) {
      if (earlier.entryVersion > 0 || (await this.landed(entry.id, earlier))) return earlier.action;
      await this.store.forget(entry.id, row);
      ours.delete(earlier.entryId);
      // It was planned against what the entry held then.
      return this.importRow(definition, (await this.plan(definition, [planned.from], entry.rights, ours))[0]!, entry, null, ours);
    }
    if (planned.problems.length > 0) return null;
    const outcome = await this.tried(definition, planned, entry);
    if (outcome === 'unchanged' || typeof outcome === 'object') return outcome;

    const plan: ImportedRow = { row, entryId: planned.entry?.id ?? this.env.newId(), action: outcome, entryVersion: 0 };
    await this.store.plan(entry.id, plan, planned.entry && entryBefore(planned.entry));
    try {
      const saved = await this.save(definition, planned, actorFor(entry), planned.entry ? {} : { id: plan.entryId });
      await this.store.settle(entry.id, row, saved.version);
    } catch (error) {
      // Something that listens to a save can fail after the entry is stored.
      if (!(await this.landed(entry.id, plan))) {
        await this.store.forget(entry.id, row);
        return problemOf(row, columnOf(error), error);
      }
    }
    ours.add(plan.entryId);
    return outcome;
  }

  /** Whether a save that was begun reached its entry. If it did, it is written down. */
  private async landed(importId: string, plan: ImportedRow): Promise<boolean> {
    const [current] = await this.entries.findEntries([plan.entryId]);
    if (!current) return false;
    // The first version the import can have left; any later one is somebody else's.
    const left = plan.action === 'created' ? 1 : ((await this.store.before(importId, plan.row))?.version ?? current.version) + 1;
    if (current.version < left) return false;
    await this.store.settle(importId, plan.row, left);
    return true;
  }

  // --- keeping count ---------------------------------------------------------------

  private count(tally: Tally, planned: PlannedRow, outcome: Outcome | null): void {
    if (typeof outcome === 'string') {
      tally.counts[outcome] += 1;
      if (outcome === 'created' && planned.heldAsDraft) tally.counts.heldAsDrafts += 1;
      return;
    }
    tally.counts.failed += 1;
    for (const problem of [...planned.problems, ...(outcome ? [outcome] : [])]) {
      if (tally.problems.length < PROBLEMS_KEPT) tally.problems.push(problem);
    }
  }

  private async eachBatch(
    entry: EntryImport,
    definition: MetaobjectDefinition,
    after: number,
    each: (rows: readonly CsvRow[], file: { ignored: readonly string[]; total: number }) => Promise<void>,
    end: (file: { ignored: readonly string[]; total: number }) => Promise<void>,
  ): Promise<void> {
    const csv = await this.store.sourceOf(entry.id);
    if (csv === null) throw new NoLongerOurs();
    const file = await this.open({ csv, fields: definition.fields, timeZone: await this.env.timeZone(), after });
    try {
      for (let rows = await file.next(); rows !== null; rows = await file.next()) await each(rows, file);
      await end(file);
    } finally {
      await file.close();
    }
  }

  private async kept(entry: EntryImport, change: Parameters<ImportStore['change']>[1]): Promise<EntryImport> {
    const next = await this.store.change(entry, change);
    if (!next) throw new NoLongerOurs();
    return next;
  }

  private moved(entry: EntryImport | null): EntryImportDto {
    if (!entry) throw changed();
    void this.carryOn(entry);
    return importDto(entry);
  }

  private async found(id: string): Promise<EntryImport> {
    const entry = await this.store.find(id);
    if (!entry) throw Object.assign(new Error(`No import with id "${id}" in this store.`), { status: 404, code: 'not_found' });
    return entry;
  }

  private async assertNoneWorking(): Promise<void> {
    if (await this.store.working()) throw refusal('entryImport.error.busy', 'another import of this store is not finished');
  }
}

type Outcome = 'created' | 'updated' | 'unchanged' | ImportProblemDto;

const rightsOf = (actor: EntryActor): ImportRights => ({
  publish: mayPublish(actor),
  files: actor.canSeeFiles !== false,
  content: actor.canSeeContent !== false,
});
const both = (a: ImportRights, b: ImportRights): ImportRights => ({
  publish: a.publish && b.publish, files: a.files && b.files, content: a.content && b.content,
});
const readerFor = ({ files, content }: ImportRights): FieldReader => ({ canSeeFiles: files, canSeeContent: content });
const actorFor = ({ userId, rights }: EntryImport): EntryActor => ({ userId, canPublish: rights.publish, ...readerFor(rights) });

const changed = () => refusal('entryImport.error.moved', 'it is not at that step any more');

const entryBefore = ({ version, values, status, publishedAt, templateSuffix }: MetaobjectEntry): EntryBefore => ({
  version, values, status, publishedAt, templateSuffix,
});

const sameEntry = (a: MetaobjectEntry, b: MetaobjectEntry): boolean =>
  isDeepStrictEqual({ ...entryBefore(a), version: 0 }, { ...entryBefore(b), version: 0 });

/** `values.kind` is about the column `kind`. */
function columnOf(error: unknown): string | null {
  const field = (error as { field?: unknown }).field;
  if (typeof field !== 'string') return null;
  if (field.startsWith('values.')) return fieldColumn(field.slice('values.'.length));
  return { handle: 'handle', status: 'status', publishedAt: 'publish_date', templateSuffix: 'template' }[field] ?? null;
}

const importDto = (entry: EntryImport): EntryImportDto => ({
  id: entry.id,
  definitionId: entry.definitionId,
  fileName: entry.fileName,
  state: entry.state,
  checking: entry.state === 'preview' && entry.total === null,
  busy: WORKING.includes(entry.state) || (entry.finishedAt === null && !(entry.state === 'preview' && entry.total !== null)),
  version: entry.version,
  totalRows: entry.total ?? 0,
  createdRows: entry.created,
  updatedRows: entry.updated,
  failedRows: entry.failed,
  unchangedRows: entry.unchanged,
  heldAsDrafts: entry.heldAsDrafts,
  ignoredColumns: entry.ignored,
  problems: entry.problems,
  canUndo: UNDOABLE.includes(entry.state) && entry.finishedAt !== null && entry.created + entry.updated > 0,
  userName: entry.userName,
  createdAt: entry.createdAt.toISOString(),
  finishedAt: entry.finishedAt?.toISOString() ?? null,
});
