/**
 * apps/api · tests/psql-sessions.mjs
 * Postgres as the platform's own executors speak to a database: statements,
 * affected rows, error codes, and transactions on connections of their own.
 *
 * Through `psql`, because the platform has no Postgres driver yet. One process
 * is one connection. Not a `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import { spawn } from 'node:child_process';

const literal = (value) => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const text = value instanceof Date ? value.toISOString() : String(value);
  return `'${text.replaceAll("'", "''")}'`;
};

/** One round trip a value would need a driver for: `$3` becomes the third one, quoted. */
export const inlined = (sql, parameters) => sql.replace(/\$(\d+)/g, (_, n) => literal(parameters[n - 1]));

class Session {
  constructor(database, schema) {
    this.process = spawn('psql', ['-X', '-d', database, '-qtA', '-v', 'VERBOSITY=verbose'], { stdio: 'pipe' });
    this.out = '';
    this.err = '';
    this.asked = 0;
    this.last = Promise.resolve();
    this.process.stderr.setEncoding('utf8').on('data', (text) => { this.err += text; });
    this.process.stdout.setEncoding('utf8').on('data', (text) => {
      this.out += text;
      this.heard?.();
    });
    this.run(`SET client_min_messages = warning; SET TIME ZONE 'UTC'; SET search_path = ${schema};`).catch(() => {});
  }

  /** In turn, as a connection does it. */
  run(sql) {
    const answer = this.last.then(() => this.ask(sql));
    this.last = answer.catch(() => {});
    return answer;
  }

  ask(sql) {
    const mark = `--done-${++this.asked}--`;
    return new Promise((resolve, reject) => {
      this.heard = () => {
        const at = this.out.indexOf(mark);
        if (at === -1) return;
        const said = this.out.slice(0, at).trim();
        this.out = '';
        this.heard = null;
        // The error text is written before the mark, on another pipe.
        setImmediate(() => {
          const error = this.err;
          this.err = '';
          const [, state, code] = /-state-(\w+)-([0-9A-Z]{5})/.exec(said) ?? [];
          const answer = said.replace(/-state-\w+-[0-9A-Z]{5}$/, '').trim();
          if (state === 'true') reject(Object.assign(new Error(error || code), { code }));
          else resolve(answer);
        });
      };
      this.process.stdin.write(`${sql}\n\\echo -state-:ERROR-:SQLSTATE\n\\echo ${mark}\n`);
    });
  }

  async query(sql, parameters = []) {
    return JSON.parse((await this.run(`SELECT COALESCE(json_agg(q), '[]') FROM (${inlined(sql, parameters)}) q;`)) || '[]');
  }

  async execute(sql, parameters = []) {
    return { affectedRows: Number(await this.run(`WITH done AS (${inlined(sql, parameters)} RETURNING 1) SELECT count(*) FROM done;`)) };
  }

  end() {
    this.process.stdin.end();
    this.process.kill();
  }
}

/** An executor over up to `size` connections, all in one schema. */
export function psqlPool(database, schema, size = 6) {
  const free = Array.from({ length: size }, () => new Session(database, schema));
  const all = [...free];
  const waiting = [];
  const take = () => (free.length > 0 ? Promise.resolve(free.pop()) : new Promise((resolve) => waiting.push(resolve)));
  const give = (session) => (waiting.length > 0 ? waiting.shift()(session) : free.push(session));
  const alone = async (work) => {
    const session = await take();
    try {
      return await work(session);
    } finally {
      give(session);
    }
  };
  return {
    query: (sql, parameters) => alone((session) => session.query(sql, parameters)),
    execute: (sql, parameters) => alone((session) => session.execute(sql, parameters)),
    /** As it is written, with nothing around it. */
    raw: (sql) => alone((session) => session.run(sql)),
    begin: async () => {
      const session = await take();
      await session.run('BEGIN;');
      let settled = false;
      const finish = (how) => async () => {
        if (settled) return;
        settled = true;
        try {
          await session.run(`${how};`);
        } finally {
          give(session);
        }
      };
      return {
        query: (sql, parameters) => session.query(sql, parameters),
        execute: (sql, parameters) => session.execute(sql, parameters),
        commit: finish('COMMIT'),
        rollback: finish('ROLLBACK'),
      };
    },
    end: () => all.forEach((session) => session.end()),
  };
}
