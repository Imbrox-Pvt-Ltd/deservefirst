/**
 * Web · stop-with-parent.cjs
 * Loaded into the server by `run-child.mjs`: when the process that started it
 * is gone, however it went, the server stops too.
 *
 * Only for the direct child. The programs that one starts inherit the option.
 * Layer: web.
 */

if (process.channel && process.env.DF_STARTED_BY === String(process.ppid)) {
  process.once('disconnect', () => {
    process.kill(process.pid, 'SIGTERM');
    setTimeout(() => process.exit(1), 20_000).unref();
  });
  // Listening must not be what keeps the process alive.
  process.channel.unref();
}
