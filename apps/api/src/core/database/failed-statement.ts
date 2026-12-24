/**
 * Core · database/failed-statement.ts
 * What a failed statement may say about itself: where, and not what was in it.
 *
 * The driver puts the whole statement on its error, every value filled in, and
 * the database quotes the offending one in its sentence. Whatever logs such an
 * error then writes down page text, email addresses and password hashes. There
 * are dozens of such places, and a job stores the sentence as well, so it is
 * taken out here, where every statement of the API and of the commands passes.
 *
 * What finds the cause stays: the code, the table, the column, the index or
 * constraint, and the statement with `?` for each value.
 * Layer: core/infrastructure.
 */

const LONGEST = 400;

/** The statement without a value in it, short enough to read. */
export function shapeOf(sql: string): string {
  const shape = sql
    .replace(/'(?:[^'\\]|\\[\s\S]|'')*'?|"(?:[^"\\]|\\[\s\S]|"")*"?/g, '?')
    .replace(/\b0x[0-9a-f]+\b|(?<![\w`.])-?\d+(?:\.\d+)?\b/gi, '?')
    .replace(/\s+/g, ' ')
    .replace(/\?(?:, ?\?)+/g, '?, …')
    .replace(/(\(\?, …\))(?:, ?\((?:\?, …|\?)\))+/g, '$1, …')
    .trim();
  return shape.length > LONGEST ? `${shape.slice(0, LONGEST)}…` : shape;
}

/** These sentences name tables, columns, accounts and limits, and never a value. */
const HARMLESS: ReadonlySet<unknown> = new Set([
  'ER_ACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR', 'ER_TABLEACCESS_DENIED_ERROR', 'ER_COLUMNACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE', 'ER_BAD_TABLE_ERROR', 'ER_TABLE_EXISTS_ERROR', 'ER_BAD_FIELD_ERROR',
  'ER_DUP_FIELDNAME', 'ER_DUP_KEYNAME', 'ER_CANT_DROP_FIELD_OR_KEY',
  'ER_BAD_NULL_ERROR', 'ER_NO_DEFAULT_FOR_FIELD', 'ER_DATA_TOO_LONG', 'ER_WARN_DATA_OUT_OF_RANGE',
  'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT', 'ER_QUERY_INTERRUPTED', 'ER_STATEMENT_TIMEOUT', 'ER_NET_PACKET_TOO_LARGE',
  'ER_OPTION_PREVENTS_STATEMENT', 'ER_RECORD_FILE_FULL', 'ER_DISK_FULL', 'ER_CHECKREAD',
]);

/**
 * The others are read from their first word to their last, so that a value
 * quoted in the middle is never taken for a name.
 */
const NAMES: Readonly<Record<string, RegExp>> = {
  key: /^Duplicate entry '[\s\S]*' for key '([\w.`-]+)'$/i,
  column: /^(?:Data truncated|Incorrect [\w ]+: '[\s\S]*') for column ([\w`'.]+) at row \d+$/i,
  constraint:
    /^(?:CONSTRAINT|Check constraint|Cannot [\w ]+: a foreign key constraint fails \(`[\w-]+`\.`\w+`, CONSTRAINT) [`']([\w.-]+)[`'] (?:failed for|is violated|FOREIGN KEY)/i,
};

const tableOf = (sql: string): string | undefined =>
  /\b(?:INTO|UPDATE|FROM|TABLE(?: IF (?:NOT )?EXISTS)?)\s+[`"]?(\w+)/i.exec(sql)?.[1];

interface DriverError extends Error {
  code?: string;
  errno?: number;
  sql?: string;
  sqlMessage?: string;
}

/**
 * The same error, so that whoever asks for its `code` still gets it, without
 * the statement and the values. One no statement caused is left as it is.
 */
export function withoutValues(error: unknown, sql: string): unknown {
  const failed = error as DriverError;
  if (!(error instanceof Error) || failed.sql === undefined) return error;

  const sentence = failed.sqlMessage ?? failed.message;
  const names = Object.entries(NAMES).flatMap(([what, pattern]) => {
    const name = pattern.exec(sentence)?.[1];
    return name ? [`${what} ${name.replace(/[`']/g, '')}`] : [];
  });
  const table = tableOf(sql);
  const before = `${failed.name}: ${failed.message}`;
  failed.message = [
    [failed.code ?? 'database error', failed.errno && `(${failed.errno})`].filter(Boolean).join(' '),
    HARMLESS.has(failed.code) ? sentence : '',
    [...(table ? [`table ${table}`] : []), ...names].join(', '),
    shapeOf(sql),
  ].filter(Boolean).join(' · ');

  // The stack begins with the message it was made with.
  const calls = (failed.stack ?? '').replace(before, '').split('\n').filter((line) => /^\s+at /.test(line));
  failed.stack = [`${failed.name}: ${failed.message}`, ...calls].join('\n');
  delete failed.sql;
  delete failed.sqlMessage;
  return failed;
}
