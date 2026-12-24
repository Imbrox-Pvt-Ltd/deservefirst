/**
 * apps/api · tests/recorded-routes.cjs
 * Loaded into an API before it starts, to write down every route it registers.
 *
 * From the server itself, so that a suite which asks for all of them needs no
 * list of its own, and a new route is in it the day it is made.
 * Layer: tests.
 */
const { writeFileSync } = require('node:fs');
const Module = require('node:module');

const load = Module._load;
Module._load = function recorded(name, ...rest) {
  const loaded = load.call(this, name, ...rest);
  if (name !== 'fastify') return loaded;
  const make = (options) => {
    const app = loaded(options);
    const routes = [];
    app.addHook('onRoute', ({ method, url, config }) => {
      for (const one of [method].flat()) routes.push({ method: one, url, asks: config?.asks ?? null });
    });
    app.addHook('onReady', async () => writeFileSync(process.env.DF_TEST_ROUTES, JSON.stringify(routes)));
    return app;
  };
  return Object.assign(make, loaded, { default: make, fastify: make });
};
