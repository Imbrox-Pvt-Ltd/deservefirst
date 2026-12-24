/**
 * Core · tenant-context/isolation-log.ts
 * What the query guard found, said once for each place in the code.
 *
 * A line names the table and the place, and never the statement: whoever reads
 * a server's log is not always somebody who may read a store's rows.
 * Layer: core.
 */

import type { UnscopedQueryError } from './query-guard';

export interface IsolationFinding {
  readonly table: string;
  /** `SqlOrderRepository.find (modules/orders/infrastructure/sql-order.repository.js:291)` */
  readonly place: string;
  /** False when it ran: another table of the statement did name the store. */
  readonly refused: boolean;
}

/** One faulty page asks its question all day, and one fault may have many places. */
const PLACES = 200;
/** What every statement passes through. The place is whoever asked these. */
const PASSED_THROUGH = ['core/query/', 'core/database/', 'core/tenant-context/', 'core/list-engine/'];

export function isolationLog(
  options: { readonly say?: (line: string) => void; readonly keep?: (finding: IsolationFinding) => Promise<unknown> } = {},
): (error: UnscopedQueryError, refused: boolean) => void {
  // eslint-disable-next-line no-console
  const say = options.say ?? ((line: string) => console.error(line));
  const said = new Set<string>();

  return (error, refused) => {
    const finding = { table: error.table, place: placeOf(error.stack ?? ''), refused };
    const key = JSON.stringify(finding);
    if (said.has(key) || said.size >= PLACES) return;
    said.add(key);
    say(
      `[isolation] ${finding.place} asks for "${finding.table}" without saying which store. ` +
        (refused ? 'It was refused.' : 'It ran, because the statement names a store for another table.') +
        ' Said once for each place.',
    );
    if (said.size === PLACES) say(`[isolation] ${PLACES} places so far. Further ones are not listed.`);
    // Kept for `platform doctor`. The line above is there already if this fails.
    void options.keep?.(finding).catch(() => undefined);
  };
}

/** The first caller outside the query layer, from the built file's own path. */
export function placeOf(stack: string): string {
  for (const line of stack.split('\n')) {
    const built = line.lastIndexOf('/dist/');
    if (built < 0 || !line.trimStart().startsWith('at ')) continue;
    const [file = '', row = ''] = line.slice(built + '/dist/'.length).split(':');
    if (PASSED_THROUGH.some((folder) => file.startsWith(folder))) continue;
    const words = line.trim().split(' ').filter((word) => word !== 'at' && word !== 'async');
    return words.length > 1 ? `${words[0]} (${file}:${row})` : `${file}:${row}`;
  }
  return 'A place that could not be told';
}
