/**
 * apps/api · tests/memory-executor.mjs
 * An executor over in-memory tables, for services small enough to deserve one.
 *
 * Enough SQL to answer what the platform-state services ask: SELECT with
 * equality and IN filters, INSERT, upsert, UPDATE and DELETE. It parses the statements
 * the services actually emit rather than pretending to be a database; joins and
 * paging are proved against a real one, over HTTP.
 *
 * It reports affected rows because the Query Adapter refuses a runner that
 * cannot count, and it counts reads per table so a test can say what a request
 * costs.
 *
 * Not a `*.test.mjs` file, so the runner does not collect it as a suite.
 * Layer: tests.
 */

export function makeExecutor() {
  const tables = new Map();
  const rowsOf = (name) => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name);
  };
  const tableOf = (sql) => /(?:FROM|INTO|UPDATE)\s+`([a-z_]+)`/i.exec(sql)?.[1] ?? '';
  const names = (sql) => [...sql.matchAll(/`([a-z_]+)`/g)].map((match) => match[1]);

  /** Equality and IN predicates, in textual order — which is bind order. */
  function matcher(sql, parameters) {
    let next = 0;
    const tests = [...sql.matchAll(/`([a-z_]+)`\s*(?:=\s*\?|IN\s*\(([?,\s]+)\))/gi)].map((match) => {
      const size = match[2] ? match[2].split('?').length - 1 : 1;
      const wanted = parameters.slice(next, next + size).map(String);
      next += size;
      return (row) => wanted.includes(String(row[match[1]]));
    });
    return (row) => tests.every((accepts) => accepts(row));
  }

  const executor = {
    tables,
    reads: [],
    /** Awaited before a read answers, so a test can hold one open. */
    beforeRead: async () => {},

    async query(sql, parameters = []) {
      const table = tableOf(sql);
      executor.reads.push(table);
      const matches = matcher(sql, parameters);
      const found = rowsOf(table).filter((row) => matches(row) && !row.deleted_at);
      await executor.beforeRead(table);
      return found.map((row) => ({ ...row }));
    },

    async execute(sql, parameters = []) {
      const table = tableOf(sql);
      const rows = rowsOf(table);

      if (/^\s*INSERT/i.test(sql)) {
        const [head, tail = ''] = sql.split(/ ON DUPLICATE KEY UPDATE /i);
        const columns = names(head.slice(0, head.search(/\bVALUES\b/i))).slice(1);
        const update = [...tail.matchAll(/`([a-z_]+)`\s*=/g)].map((match) => match[1]);
        for (let at = 0; at < parameters.length; at += columns.length) {
          const row = Object.fromEntries(columns.map((name, i) => [name, parameters[at + i]]));
          const existing =
            tail && rows.find((old) => old.handle === row.handle && old.store_id === row.store_id);
          if (existing) for (const name of update) existing[name] = row[name];
          else rows.push(row);
        }
        return { affectedRows: parameters.length / columns.length };
      }

      if (/^\s*UPDATE/i.test(sql)) {
        const [, sets, where] = /\bSET\b([\s\S]*)\bWHERE\b([\s\S]*)/i.exec(sql);
        const columns = names(sets);
        const matches = matcher(where, parameters.slice(columns.length));
        const touched = rows.filter(matches);
        for (const row of touched) columns.forEach((name, i) => { row[name] = parameters[i]; });
        return { affectedRows: touched.length };
      }

      const matches = matcher(sql, parameters);
      const kept = rows.filter((row) => !matches(row));
      tables.set(table, kept);
      return { affectedRows: rows.length - kept.length };
    },

    /** One connection, and a real rollback: a refused change must leave nothing. */
    async begin() {
      const before = new Map([...tables].map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]));
      return {
        query: executor.query,
        execute: executor.execute,
        async commit() {},
        async rollback() {
          tables.clear();
          for (const [name, rows] of before) tables.set(name, rows);
        },
      };
    },
  };
  return executor;
}
