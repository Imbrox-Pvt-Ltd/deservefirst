/**
 * Platform CLI · adopt-sync.mjs
 * Lets `migrate` finish on a database an early `db:sync` got to first.
 *
 * Before it learned to refuse, `db:sync` added this release's columns to a
 * database that already had stores, and recorded nothing. Every module nobody
 * had decided about went off, and `migrate` then stopped at 0003, whose first
 * column was already there: no way forward and no way back.
 *
 * For the migrations of that release, and only those, a column or an index that
 * is already there counts as made, one to be dropped that is not there as gone, and the rest of the file runs. Each was read
 * for this: every data step in them gives the same answer run twice. A later
 * migration still stops, because nobody has checked that about it.
 * Layer: tooling.
 */

const ADOPTABLE = new Set([
  '0003', '0004', '0005', '0006', '0007', '0008', '0009', '0010', '0011', '0012', '0013', '0014',
  '0020', '0021', '0022', '0023', '0024', '0025', '0026', '0027', '0028', '0029', '0030',
  '0033', '0034', '0035', '0038', '0040', '0041', '0042', '0043', '0044', '0045',
  '0046', '0047', '0048', '0049', '0050', '0051', '0053', '0054',
]);

const DUPLICATE_COLUMN = 1060;
const DUPLICATE_INDEX = 1061;
const NOTHING_TO_DROP = 1091;

const columnsOf = async (connection, table) =>
  new Set((await connection.query(`SHOW COLUMNS FROM \`${table}\``))[0].map((row) => String(row.Field)));

/**
 * What 0003 must not mistake for a decision.
 *
 * A row can carry a version or a prepared store list with nothing decided.
 * There were none before release states, so 0003 reads "not on" as off and
 * would record it. Without the row it records the module as public, which is
 * what it was. The list itself is in another table and stays.
 */
export async function beforeMigration(connection, version) {
  if (version !== '0003') return;
  const columns = await columnsOf(connection, 'platform_module_states').catch(() => new Set());
  if (!columns.has('release_state')) return;
  await connection.query(
    'DELETE FROM `platform_module_states` WHERE `enabled` IS NULL AND `release_state` IS NULL',
  );
}

/** True when a statement failed only because its work was already done. */
export async function alreadyDone(connection, version, statement, error) {
  if (!ADOPTABLE.has(version)) return false;
  if (error?.errno === DUPLICATE_INDEX) return true;
  // What this release takes away is not there when db:sync made the table.
  if (error?.errno === NOTHING_TO_DROP) return /^ALTER TABLE `\w+` DROP (INDEX|COLUMN) `\w+`$/i.test(statement);
  if (error?.errno !== DUPLICATE_COLUMN) return false;

  const table = /^ALTER TABLE `(\w+)`/i.exec(statement)?.[1];
  if (!table) return false;
  // One statement may add several, and it adds none when one is there already.
  const present = await columnsOf(connection, table);
  const parts = statement.replace(/^ALTER TABLE `\w+`\s*/i, '').split(/,\s*(?=ADD COLUMN)/i);
  for (const part of parts) {
    const name = /^ADD COLUMN `(\w+)`/i.exec(part.trim())?.[1];
    if (!name) return false;
    if (!present.has(name)) await connection.query(`ALTER TABLE \`${table}\` ${part.trim()}`);
  }
  return true;
}
