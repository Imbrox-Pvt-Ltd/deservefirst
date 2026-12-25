/**
 * Storefront · application/pixel-service.ts
 * Adding, changing, connecting and removing a store's custom pixels.
 * Layer: application.
 */

import { Script } from 'node:vm';

import {
  hasMarkup,
  PIXEL_CODE_MAX,
  PIXEL_NAME_MAX,
  PIXELS_MAX,
  pixelCode,
  purposesOf,
  type Pixel,
  type PixelRefusal,
} from '../domain/pixels';
import { isDuplicateKey } from '../../core/entity-toolkit/named-write';
import { preferenceText } from '../domain/preferences';

type Field = 'name' | 'code' | 'purposes';

const CONFLICTS: ReadonlySet<PixelRefusal> = new Set(['pixel.error.changed', 'pixel.error.nameTaken', 'pixel.error.tooMany']);

export class PixelRefused extends Error {
  readonly status: number;
  readonly code: string;
  constructor(
    readonly reason: PixelRefusal,
    readonly pointer?: Field,
    readonly params: Readonly<Record<string, string | number>> = {},
  ) {
    super(`Pixel refused: ${reason}`);
    this.name = 'PixelRefused';
    const gone = reason === 'pixel.error.gone';
    const conflict = CONFLICTS.has(reason);
    this.status = gone ? 404 : conflict ? 409 : 422;
    this.code = gone ? 'not_found' : conflict ? 'conflict' : 'validation_failed';
  }
}

export interface PixelPorts {
  newId(): string;
  all(): Promise<readonly Pixel[]>;
  byId(id: string): Promise<Pixel | null>;
  /** The partner whose seat this is done from. Null for the store's own people. */
  partner?(): string | null;
  insert(pixel: Pixel): Promise<void>;
  /** False when the stored version is no longer `next.version - 1`. */
  update(next: Pixel): Promise<boolean>;
  remove(id: string): Promise<void>;
  changed(pixel: Pick<Pixel, 'id' | 'connected'>): Promise<void>;
}

export class PixelService {
  constructor(private readonly ports: PixelPorts) {}

  /** Whose hands it went through, this change included. */
  private hands(before: readonly string[] = []): readonly string[] {
    const partner = this.ports.partner?.() ?? null;
    return partner === null || before.includes(partner) ? before : [...before, partner];
  }

  list(): Promise<readonly Pixel[]> {
    return this.ports.all();
  }

  async get(id: string): Promise<Pixel> {
    const pixel = await this.ports.byId(id);
    if (!pixel) throw new PixelRefused('pixel.error.gone');
    return pixel;
  }

  /** Named only. It asks for everything until its writer says otherwise, and is not connected. */
  async create(input: { readonly name?: unknown }): Promise<Pixel> {
    const all = await this.ports.all();
    if (all.length >= PIXELS_MAX) throw new PixelRefused('pixel.error.tooMany', undefined, { max: PIXELS_MAX });
    const pixel: Pixel = {
      id: this.ports.newId(),
      name: nameOf(input.name, all),
      code: '',
      connected: false,
      purposes: ['analytics', 'marketing'],
      sellsData: true,
      version: 1,
      partnerIds: this.hands(),
    };
    await this.ports.insert(pixel).catch(refuseTaken);
    return pixel;
  }

  /** Only what is named changes. A connected one says the new thing on the next page. */
  async save(id: string, input: {
    readonly name?: unknown;
    readonly code?: unknown;
    readonly connected?: unknown;
    readonly purposes?: unknown;
    readonly sellsData?: unknown;
    readonly expectedVersion?: unknown;
  }): Promise<Pixel> {
    const current = await this.get(id);
    if (typeof input.expectedVersion === 'number' && input.expectedVersion !== current.version) {
      throw new PixelRefused('pixel.error.changed');
    }
    const purposes = input.purposes === undefined ? current.purposes : purposesOf(input.purposes);
    if (!purposes) throw new PixelRefused('pixel.error.purposes', 'purposes');
    const next: Pixel = {
      id,
      name: input.name === undefined ? current.name : nameOf(input.name, (await this.ports.all()).filter((one) => one.id !== id)),
      code: input.code === undefined ? current.code : codeOf(input.code),
      connected: typeof input.connected === 'boolean' ? input.connected : current.connected,
      purposes,
      sellsData: typeof input.sellsData === 'boolean' ? input.sellsData : current.sellsData,
      version: current.version + 1,
      partnerIds: this.hands(current.partnerIds),
    };
    if (next.connected && next.code.trim() === '') throw new PixelRefused('pixel.error.codeMissing', 'code');
    if (!(await this.ports.update(next).catch(refuseTaken))) throw new PixelRefused('pixel.error.changed');
    await this.ports.changed(next);
    return next;
  }

  async remove(id: string): Promise<void> {
    await this.get(id);
    await this.ports.remove(id);
    await this.ports.changed({ id, connected: false });
  }
}

/** Two at once of one name: both found it free, and the database keeps the first. */
function refuseTaken(error: unknown): never {
  throw isDuplicateKey(error) ? new PixelRefused('pixel.error.nameTaken', 'name') : error;
}

function nameOf(value: unknown, others: readonly Pixel[]): string {
  const name = preferenceText(value);
  if (name === null) throw new PixelRefused('pixel.error.nameMissing', 'name');
  if (name.length > PIXEL_NAME_MAX) throw new PixelRefused('pixel.error.nameLong', 'name', { max: PIXEL_NAME_MAX });
  if (others.some((one) => one.name.toLowerCase() === name.toLowerCase())) throw new PixelRefused('pixel.error.nameTaken', 'name');
  return name;
}

function codeOf(value: unknown): string {
  const code = pixelCode(value);
  if (code.length > PIXEL_CODE_MAX) throw new PixelRefused('pixel.error.codeLong', 'code', { max: PIXEL_CODE_MAX });
  if (hasMarkup(code)) throw new PixelRefused('pixel.error.codeTags', 'code');
  try {
    // Read and never run: a broken script would be silent on every page.
    new Script(code, { filename: 'pixel' });
  } catch (error) {
    const line = /^pixel:(\d+)/.exec(String((error as Error).stack))?.[1] ?? '1';
    throw new PixelRefused('pixel.error.codeBroken', 'code', { line: Number(line), problem: (error as Error).message });
  }
  return code;
}
