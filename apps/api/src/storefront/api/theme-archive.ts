/**
 * Storefront · api/theme-archive.ts
 * A theme's archive, however it arrived, becomes an installed theme.
 *
 * One door for every route that takes an archive, so the limit and the refusals
 * are the same for all of them. Nothing here reads the archive: `installTheme`
 * has that done on a render thread, which is stopped when it takes too long.
 * Hand it the bytes as they came. Unpacking them first undoes that.
 * Layer: api.
 */

import { ThemeInstallError, type InstalledTheme } from '../application';

/** The archive itself, whatever carries it. */
export const THEME_ARCHIVE_LIMIT_BYTES = 50 * 1024 * 1024;

export interface ThemeInstaller {
  installTheme(storeId: string, archive: Buffer, name?: string): Promise<InstalledTheme>;
}

/** Everything a stream sends, given up on as soon as it is too much. */
async function whole(archive: Buffer | AsyncIterable<Buffer>): Promise<Buffer> {
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of Buffer.isBuffer(archive) ? [archive] : archive) {
    length += part.byteLength;
    if (length >= THEME_ARCHIVE_LIMIT_BYTES) {
      throw Object.assign(new Error('A theme archive must be smaller than 50 MB.'), {
        status: 422,
        code: 'archive_too_large',
        reason: 'themes.error.tooLarge',
      });
    }
    parts.push(part);
  }
  return parts.length === 1 ? parts[0]! : Buffer.concat(parts, length);
}

/** Installs it, unpublished, or refuses with every problem it has. */
export async function installThemeArchive(
  installer: ThemeInstaller,
  storeId: string,
  sent: Buffer | AsyncIterable<Buffer>,
  name?: string,
): Promise<InstalledTheme> {
  const archive = await whole(sent);
  if (archive.byteLength === 0) {
    throw Object.assign(new Error('Attach a theme archive to install.'), {
      status: 422,
      code: 'validation_failed',
      reason: 'themes.error.install.none',
    });
  }
  try {
    return await installer.installTheme(storeId, archive, name);
  } catch (error) {
    if (!(error instanceof ThemeInstallError)) throw error;
    /**
     * Every problem, not the first. Somebody packaging a theme wants the list:
     * a conversation where each fix reveals the next complaint is how a
     * developer gives up on a platform.
     */
    throw Object.assign(new Error(error.message), {
      status: 422,
      code: 'validation_failed',
      reason: `themes.error.install.${error.code}`,
      params: { count: error.problems.length },
      problems: error.problems,
    });
  }
}
