/**
 * Storefront · domain/own-scripts.ts
 * The nonce on a theme's own script files, so an enforced policy lets them run.
 *
 * A theme writes `<script src="{{ 'theme.js' | asset_url }}">`, and
 * `strict-dynamic` makes the browser ignore the host list, so a tag without the
 * nonce is blocked. Themes written elsewhere do not know to add one.
 *
 * The tag is recognised in the theme's FILE, before anything is rendered. What
 * a merchant or a visitor typed only arrives during the render, so no markup of
 * theirs can be recognised here. The address must be a literal file name
 * through `asset_url`, and the tag may hold no other output.
 *
 * Inline scripts and scripts from other hosts are left alone: those stay the
 * theme author's to mark, and `theme:check` names the inline ones.
 * Layer: domain (pure).
 */

import type { ThemeSource } from './theme-source';

const OWN_SCRIPT =
  /<script\b(?=[^<>{}]*\bsrc\s*=\s*(["'])\{\{-?\s*(["'])[\w.@-]+\2\s*\|\s*asset_url\s*-?\}\}\1[^<>{}]*>)(?![^<>{}]*\bnonce\b)(?![^<>{}]*\{\{[^{}]*\}\}[^<>{}]*\bnonce\b)/gi;

const NONCE =
  '<script{% if content_security_policy_nonce != blank %} nonce="{{ content_security_policy_nonce }}"{% endif %}';

export function markOwnScripts(liquid: string): string {
  return liquid.replace(OWN_SCRIPT, NONCE);
}

/** The same theme, with its own script tags marked. */
export function withOwnScripts(source: ThemeSource): ThemeSource {
  return {
    exists: (path) => source.exists(path),
    list: (directory) => source.list(directory),
    read: async (path) => {
      const text = await source.read(path);
      return text !== null && path.endsWith('.liquid') ? markOwnScripts(text) : text;
    },
    // Compiled templates are kept by this key, and these are not the same ones.
    ...(source.reuseKey
      ? { reuseKey: async () => `${await source.reuseKey?.()}:own-scripts` }
      : {}),
  };
}

/** Whether an address is one of the theme's own files, exactly as `asset_url` writes it. */
export function isOwnAsset(url: string, assetBaseUrl: string): boolean {
  // slow-pattern: our own configuration, never a request.
  const base = `${assetBaseUrl.replace(/\/+$/, '')}/`;
  return url.startsWith(base) && /^\w[\w@-]*(\.[\w@-]+)*(\?v=[\w.%-]*)?$/.test(url.slice(base.length));
}
