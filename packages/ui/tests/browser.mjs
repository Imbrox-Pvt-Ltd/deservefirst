/**
 * UI · tests/browser.mjs
 * The built kit in a real browser, for behaviour only a browser has.
 *
 * No browser driver is a dependency of this repository. Point `DF_PLAYWRIGHT`
 * at an installed `playwright` or `playwright-core` package, and `DF_BROWSERS`
 * at the engines it can run (`chromium,webkit,firefox`), to run these; without
 * it they say they were skipped.
 * Layer: ui/tests.
 */

import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../../../', import.meta.url));
const ts = createRequire(`${repository}package.json`)('typescript');
const web = createRequire(`${repository}apps/web/package.json`);
const contracts = `${repository}packages/contracts/dist/index.js`;

export const driver = process.env.DF_PLAYWRIGHT;
export const engines = (process.env.DF_BROWSERS ?? 'chromium').split(',');

/** The entry and everything it requires, as one script. */
export function bundle(entry) {
  const modules = new Map();
  const find = (name, from) => {
    if (name === '@deservefirst/contracts') return contracts;
    if (name.startsWith('.')) {
      const base = resolve(dirname(from), name);
      return [base, `${base}.js`, `${base}/index.js`].find((path) => existsSync(path) && statSync(path).isFile());
    }
    try {
      return createRequire(from).resolve(name);
    } catch {
      return web.resolve(name);
    }
  };
  const link = (code, from) =>
    code.replace(/require\((['"])([^'"]+)\1\)/g, (call, _quote, name) => {
      const path = find(name, from);
      return path ? `require(${JSON.stringify(add(path))})` : call;
    });
  const add = (path) => {
    const file = realpathSync(path);
    if (modules.has(file)) return file;
    modules.set(file, '');
    const code = readFileSync(file, 'utf8');
    const common = file.includes('packages/ui/dist')
      ? ts.transpileModule(code, { compilerOptions: { module: 1, target: 9 } }).outputText
      : code;
    modules.set(file, link(common, file));
    return file;
  };
  const start = link(entry, `${repository}packages/ui/dist/entry.js`);
  const table = [...modules].map(([file, code]) => `${JSON.stringify(file)}:function(require,module,exports){${code}\n}`);
  return `(function(){var process={env:{NODE_ENV:'development'}},all={${table.join(',\n')}},made={};
    function require(id){if(!made[id]){made[id]={exports:{}};all[id](require,made[id],made[id].exports)}return made[id].exports}
    ${start}})();`;
}

export const styles = readFileSync(`${repository}packages/ui/styles.css`, 'utf8');

export const launch = (engine) => {
  const loaded = createRequire(import.meta.url)(driver);
  return loaded[engine].launch();
};
