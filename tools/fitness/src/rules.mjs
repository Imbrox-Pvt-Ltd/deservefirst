/**
 * Fitness · rules.mjs
 * The fitness functions (§14.2). CI fails the build on any violation — this is
 * what turns the Module Standard from a convention into a law. A rule a test
 * enforces beats a rule in a doc nobody reads.
 * Layer: tooling.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join as joinPath, posix, relative as relativePath, sep as sepChar } from 'node:path';

import { classify, extractImports, lineOf, violation } from './context.mjs';

/**
 * Resolves an import specifier to a repo-relative path when it is relative, so
 * `../../shipping/application/x` is recognised as reaching into another module.
 * Bare package specifiers are returned unchanged.
 */
function resolveSpecifier(fromRelativePath, specifier) {
  if (!specifier.startsWith('.')) return specifier;
  return posix.normalize(posix.join(posix.dirname(fromRelativePath), specifier));
}

/**
 * §33.2 — every source file opens with a header comment stating what it does,
 * its layer and its module. Greppable, and invaluable for agents navigating.
 */
export const fileHeaders = {
  name: 'file-headers',
  description: 'Every source file has a header comment (§33.2)',
  run(sources) {
    const violations = [];
    for (const source of sources) {
      if (source.exemptFromHeader) continue;
      // A directive prologue ('use client', 'use server') must be the first
      // statement in the file, so the header comment follows it rather than
      // preceding it. Skip past any directives before looking for the header.
      const body = source.text.replace(/^\s*(['"])use (client|server)\1;?\s*/g, '');
      if (!/^\s*\/\*\*/.test(body)) {
        violations.push(
          violation(source.relativePath, 1, 'file-headers', 'file does not open with a /** header comment'),
        );
        continue;
      }
      // Read the whole leading block, not a fixed prefix — headers legitimately
      // vary in length, and truncating produced false failures.
      const end = body.indexOf('*/');
      const head = end === -1 ? body : body.slice(0, end);
      if (!/Layer:/i.test(head)) {
        violations.push(
          violation(source.relativePath, 1, 'file-headers', 'header comment does not state its Layer'),
        );
      }
    }
    return violations;
  },
};

/**
 * §14.1 — a module imports NOTHING from another module except its published
 * contracts/. This is the rule that lets an agent work on one module without
 * breaking others.
 */
export const moduleBoundaries = {
  name: 'module-boundaries',
  description: 'No module imports another module\'s internals — only its contracts/ (§14.1)',
  run(sources) {
    const violations = [];
    for (const source of sources) {
      const info = classify(source.relativePath);
      if (!info || info.kind !== 'module') continue;

      for (const specifier of extractImports(source.text)) {
        const resolved = resolveSpecifier(source.relativePath, specifier);
        const crossModule = /(?:^|\/)modules\/([^/]+)\/(.+)$/.exec(resolved);
        if (!crossModule) continue;
        const [, targetModule, targetPath] = crossModule;
        if (targetModule === info.module) continue;
        if (targetPath.startsWith('contracts')) continue;

        violations.push(
          violation(
            source.relativePath,
            lineOf(source.text, source.text.indexOf(specifier)),
            'module-boundaries',
            `imports "${specifier}" — module "${targetModule}" may only be reached through its contracts/`,
          ),
        );
      }
    }
    return violations;
  },
};

/**
 * §14.1 — layer dependency law. api → application → domain; infrastructure
 * implements interfaces declared in domain/application; domain imports no
 * framework code and stays pure.
 */
export const layerLaw = {
  name: 'layer-law',
  description: 'api → application → domain; domain stays framework-free (§14.1)',
  run(sources) {
    const violations = [];
    const forbidden = {
      // layer → layers it may not import
      domain: ['application', 'infrastructure', 'api'],
      application: ['api'],
      api: ['infrastructure'],
    };
    const frameworkPackages = [
      '@nestjs/', 'typeorm', 'fastify', 'express', 'next/', 'react',
      'pg', 'ioredis', 'bullmq',
    ];

    for (const source of sources) {
      const info = classify(source.relativePath);
      if (!info || info.kind !== 'module') continue;
      const banned = forbidden[info.layer];

      for (const specifier of extractImports(source.text)) {
        const line = lineOf(source.text, source.text.indexOf(specifier));
        const resolved = resolveSpecifier(source.relativePath, specifier);

        if (banned) {
          const target = classify(resolved);
          if (target && banned.includes(target.layer)) {
            violations.push(
              violation(
                source.relativePath,
                line,
                'layer-law',
                `layer "${info.layer}" may not import from "${target.layer}" (${specifier})`,
              ),
            );
          }
        }

        if (info.layer === 'domain') {
          for (const pkg of frameworkPackages) {
            if (specifier === pkg || specifier.startsWith(pkg)) {
              violations.push(
                violation(
                  source.relativePath,
                  line,
                  'layer-law',
                  `domain/ must stay pure — it imports framework package "${specifier}"`,
                ),
              );
            }
          }
        }
      }
    }
    return violations;
  },
};

/**
 * §33.3 — shipped code, comments, UI and public docs must never name a
 * competitor platform. Internal design docs under PLAN/ and REQUIREMENT/ are
 * excluded from the walk entirely, so only shipped source is checked.
 */
export const competitorNames = {
  name: 'competitor-names',
  description: 'No third-party platform names in shipped code (§33.3)',
  run(sources, rootDir) {
    const violations = [];
    /**
     * No word boundaries, deliberately.
     *
     * `\bshopify\b` does not match `shopify_asset_url` — an underscore is a word
     * character, so there is no boundary after "shopify". That is precisely the
     * form the name takes when it matters most: an identifier, a filter name, a
     * config key. The rule passed a whole release with one in the tree.
     */
    const names = [/shopify/i, /magento/i, /wordpress/i, /woocommerce/i];

    /**
     * A theme is not source and is shipped, so §33.3 applies to it — and until
     * now nothing scanned one. The seeded starter theme is 16 `.liquid`,
     * `.json` and `.css` files a shopper reads; its author checked them for
     * competitor names BY HAND and said so, which is how it was known to be
     * clean rather than proven. A theme is precisely where such a name arrives,
     * because a theme is the thing people port from another platform.
     *
     * Collected here rather than in `loadSources` on purpose: these files have
     * no layers to police and no header convention, so widening the shared
     * collector would hand them to every rule that reads source.
     */
    const shipped = [];
    if (rootDir) {
      const scan = (dir) => {
        let entries;
        try {
          entries = readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.next') continue;
          const full = joinPath(dir, entry.name);
          if (entry.isDirectory()) scan(full);
          else if (/\.(liquid|css)$/.test(entry.name) || /-theme\/.*\.(js|json|svg)$/.test(full) || /theme.*\.json$/.test(full)) {
            shipped.push({
              relativePath: relativePath(rootDir, full).split(sepChar).join('/'),
              text: readFileSync(full, 'utf8'),
            });
          }
        }
      };
      scan(joinPath(rootDir, 'tools/platform-cli/seed-theme'));
      scan(joinPath(rootDir, 'tools/platform-cli/blog-theme'));
      scan(joinPath(rootDir, 'packages/ui'));
    }

    for (const source of [...sources, ...shipped]) {
      // The aliases table is where these names are *defined*; exempt it.
      if (source.relativePath === 'packages/config/src/branding.ts') continue;


      // A dependency's package name is not branding — we cannot rename an npm
      // package, and the design system is a decided dependency. What §33.3
      // actually protects is what a user or reader sees, so import specifiers
      // are excluded from the scan and policed by the rule below instead.
      const withoutSpecifiers = source.text.replace(
        /(?:from\s+|require\(\s*)['"][^'"]+['"]/g,
        'from "_"',
      );

      for (const pattern of names) {
        const match = pattern.exec(withoutSpecifiers);
        if (match) {
          violations.push(
            violation(
              source.relativePath,
              lineOf(withoutSpecifiers, match.index),
              'competitor-names',
              `contains "${match[0]}" — use the alias from packages/config/src/branding.ts`,
            ),
          );
        }
      }

      // The containment rule: only the design-system wrapper may depend on the
      // vendor package. If any module imported it directly, swapping or
      // re-theming the library would stop being a one-package change.
      if (!source.relativePath.startsWith('packages/ui/')) {
        for (const specifier of extractImports(source.text)) {
          if (/^@shopify\//.test(specifier)) {
            violations.push(
              violation(
                source.relativePath,
                lineOf(source.text, source.text.indexOf(specifier)),
                'competitor-names',
                `imports "${specifier}" directly — consume it through @deservefirst/ui instead`,
              ),
            );
          }
        }
      }
    }

    return violations;
  },
};

/**
 * §33.1 — the platform name and every brand value resolve from one config.
 * A hardcoded brand string means renaming the platform stops being a one-file
 * change.
 */
export const brandingSingleSource = {
  name: 'branding-single-source',
  description: 'No hardcoded brand string outside the branding config (§33.1)',
  run(sources) {
    const violations = [];
    const pattern = /['"`]DeserveFirst['"`]/;
    for (const source of sources) {
      if (source.relativePath.startsWith('packages/config/')) continue;
      const match = pattern.exec(source.text);
      if (match) {
        violations.push(
          violation(
            source.relativePath,
            lineOf(source.text, match.index),
            'branding-single-source',
            'hardcoded platform name — read it from @deservefirst/config branding',
          ),
        );
      }
    }
    return violations;
  },
};

/**
 * §5.5, §14.2 — no module implements its own caching, rate limiting, money maths,
 * date formatting or slugification. Core owns them; re-implementing breaks DRY
 * in a way that is checkable rather than aspirational (§32).
 */
export const coreServicesOnly = {
  name: 'core-services-only',
  description: 'Modules must not re-implement Core primitives (§32)',
  run(sources) {
    const violations = [];
    const banned = [
      { pattern: /function\s+slugify\b/, hint: 'use the Core slug service' },
      { pattern: /new\s+Intl\.NumberFormat\s*\([^)]*currency/, hint: 'use the Core Money formatter' },
      { pattern: /\btoFixed\s*\(\s*2\s*\)/, hint: 'money is integer minor units — use the Money value object' },
      { pattern: /createClient\s*\(\s*['"]redis/, hint: 'use the Core cache service' },
    ];
    for (const source of sources) {
      const info = classify(source.relativePath);
      if (!info || info.kind !== 'module') continue;
      for (const rule of banned) {
        const match = rule.pattern.exec(source.text);
        if (match) {
          violations.push(
            violation(
              source.relativePath,
              lineOf(source.text, match.index),
              'core-services-only',
              `re-implements a Core primitive — ${rule.hint}`,
            ),
          );
        }
      }
    }
    return violations;
  },
};

/**
 * §14.2, §20.1 — no query runs without tenant scope. This is the single most
 * important isolation rule; the heuristic here catches raw repository queries
 * that never mention the store boundary.
 */
export const tenantScope = {
  name: 'tenant-scope',
  description: 'Every repository query is tenant-scoped (§14.2, §20.1)',
  run(sources) {
    const violations = [];
    const queryPattern = /\.(find|findOne|findMany|createQueryBuilder|query|update|delete)\s*\(/;
    for (const source of sources) {
      const info = classify(source.relativePath);
      if (!info || info.kind !== 'module' || info.layer !== 'infrastructure') continue;
      if (!queryPattern.test(source.text)) continue;

      const mentionsScope = /storeId|store_id|tenantId|tenant_id|withStoreScope/.test(source.text);

      /**
       * A repository on the Query Adapter is scoped by construction.
       *
       * This rule looked for a MENTION of the boundary, which was the best
       * evidence available while every repository wrote its own predicate. It
       * is now the weaker evidence: the adapter INJECTS the tenant from ambient
       * context (§4.10), so a migrated repository correctly stops naming
       * `store_id` — and would have failed this rule for getting safer.
       *
       * `scope: 'none'` is the deliberate escape, so a file using it is making
       * a cross-tenant claim and still owes the reader a mention or a header.
       */
      const usesAdapter =
        /from '(\.\.\/)+core\/query'/.test(source.text) && !source.text.includes("scope: 'none'");

      /**
       * Some entities genuinely have no store: a user, a session, a login flow,
       * a verification token. They belong to a PERSON, and scoping them by
       * store would be wrong rather than merely unnecessary.
       *
       * Declared rather than exempted by path, so the claim is visible at the
       * top of the file that makes it and a reviewer can disagree with it. A
       * path list in this rule would have moved the decision somewhere nobody
       * reading the repository will look.
       */
      const declaresPlatformScope = /Scope:\s*platform/i.test(source.text);

      /**
       * And some belong to an ORGANISATION rather than to a store or to nobody.
       *
       * Ad campaigns are the case that showed this rule had only two boxes: a
       * campaign is a partner agency's, scoped by `organization_id` on every
       * statement, and neither "mentions store_id" nor "Scope: platform" is
       * true of it. Writing "platform" to satisfy the rule would have been a
       * lie in a header whose whole purpose is to be checked by a reader, which
       * is worse than the rule missing a case.
       *
       * Held to the same standard as the platform claim: a written declaration
       * a reviewer can disagree with, not a path exemption.
       */
      const declaresOrganizationScope =
        /Scope:\s*organi[sz]ation/i.test(source.text) || /organization_id/.test(source.text);

      if (!mentionsScope && !declaresPlatformScope && !declaresOrganizationScope && !usesAdapter) {
        violations.push(
          violation(
            source.relativePath,
            1,
            'tenant-scope',
            'repository issues queries but never references a tenant boundary — ' +
              'scope them, or state "Scope: platform" / "Scope: organization" in the header ' +
              'if the entity has no store',
          ),
        );
      }
    }
    return violations;
  },
};

/**
 * §24.4 — shareable is not the same as leaky. Tokens, passwords, PII and secrets
 * must never appear in a URL schema; URLs are logged, cached and shared.
 */
export const urlSafety = {
  name: 'url-safety',
  description: 'No sensitive parameter names in URL schemas (§24.4)',
  run(sources) {
    const violations = [];

    /**
     * Matched in PARAMETER position only, not wherever the word appears.
     *
     * It used to match any quoted occurrence followed by a comma or colon,
     * which flagged `id: 'password'` — the name of a sign-in method, which
     * travels as `?signup_strategy=password` and is the method's name rather
     * than anybody's password. Widening a rule until it catches correct code
     * teaches people to route around it, so it now matches the three shapes
     * that actually put a secret in a URL:
     *   ?password=…            a literal query string
     *   params.set('password') built through URLSearchParams
     *   { 'password': … }      a quoted key in a query schema
     *
     * A fourth — a bare `password: string` — was tried and removed. It matches
     * TYPE ANNOTATIONS rather than URLs, and flagged two pieces of correct
     * code: the `secret: string` parameter of the otpauth:// builder, where the
     * secret is required by the TOTP standard and the URI only ever becomes a
     * QR code, and the `{ access_token: string }` shape of a JSON response body,
     * which is not a URL at all.
     */
    const WORDS = 'access_token|refresh_token|password|secret|api_key|apikey|ssn|cvv';
    const sensitive = new RegExp(
      [
        String.raw`[?&](?:${WORDS})=`,
        String.raw`\.(?:set|append|get|has|delete)\(\s*['"](?:${WORDS})['"]`,
        String.raw`['"](?:${WORDS})['"]\s*:`,
      ].join('|'),
      'i',
    );
    for (const source of sources) {
      if (!/URLSearchParams|searchParams|\?\w+=/.test(source.text)) continue;
      if (source.relativePath === 'packages/contracts/src/list-query.ts') continue;
      const match = sensitive.exec(source.text);
      if (match) {
        violations.push(
          violation(
            source.relativePath,
            lineOf(source.text, match.index),
            'url-safety',
            `sensitive parameter "${match[0]}" in a URL schema`,
          ),
        );
      }
    }
    return violations;
  },
};


/**
 * A platform permission is never grantable to a tenant role.
 *
 * `platform.modules.manage` and `platform.settings.manage` were declared with
 * `categories: ['organization']`, which made them grantable to a merchant's own
 * owner role — and the seed granted every declared permission, so the seeded
 * store owner could disable a module for every store on the platform.
 *
 * The category is what decides whether a permission can be handed to a tenant
 * at all, so the check belongs on the declaration rather than on any of the
 * three places that later read it. One of those three was already a backstop
 * and still let it through.
 */
export const platformPermissionsAreOperatorOnly = {
  name: 'platform-permissions-are-operator-only',
  description: 'A platform.* permission is grantable only to the platform category',
  run(sources) {
    const violations = [];

    for (const source of sources) {
      if (!/\.manifest\.ts$/.test(source.relativePath)) continue;

      // Each declaration is `{ key: 'x', ... categories: [...] }`. Matched as a
      // block so a key and the categories beside it stay associated.
      const pattern = /key:\s*'(platform\.[^']+)'([\s\S]{0,400}?)categories:\s*\[([^\]]*)\]/g;
      let match;

      while ((match = pattern.exec(source.text)) !== null) {
        const [, key, , categories] = match;
        const listed = categories
          .split(',')
          .map((entry) => entry.trim().replace(/^'|'$/g, ''))
          .filter(Boolean);

        const tenant = listed.filter((category) => category !== 'platform');
        if (tenant.length === 0) continue;

        violations.push(
          violation(
            source.relativePath,
            source.text.slice(0, match.index).split('\n').length,
            'platform-permissions-are-operator-only',
            `"${key}" governs every store but is grantable to the ${tenant.join(', ')} ` +
              'category, so a tenant role can hold it. Use categories: [\'platform\'].',
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * liquidjs is imported in exactly one file.
 *
 * The storefront engine wraps liquidjs behind our own interface so the choice
 * stays reversible — PLAN/07 records why that matters: liquidjs is a
 * third-party port of Liquid rather than the reference implementation, and if
 * fidelity ever outweighs latency we run the real gem out-of-process instead.
 * That swap is a one-file change only for as long as this holds.
 *
 * It is the kind of boundary that erodes quietly. Somebody needs a `Drop`
 * subclass, imports the type directly because it is right there, and the
 * abstraction is load-bearing in name only. So it is a rule rather than a
 * convention in a README.
 */
export const noDirectLiquid = {
  name: 'no-direct-liquid',
  description: 'Only the storefront engine boundary may import liquidjs',
  run(sources) {
    const violations = [];
    const allowed = 'apps/api/src/storefront/engine/liquid.ts';

    for (const source of sources) {
      if (source.relativePath === allowed) continue;

      const match = /(?:from\s+['"]liquidjs['"]|require\(\s*['"]liquidjs['"]\s*\))/.exec(
        source.text,
      );
      if (!match) continue;

      violations.push(
        violation(
          source.relativePath,
          lineOf(source.text, match.index),
          'no-direct-liquid',
          `imports liquidjs directly. Only ${allowed} may — import from ` +
            "'./engine' (or '../engine') instead, and add what you need to its interface.",
        ),
      );
    }

    return violations;
  },
};

/**
 * A drop never exposes a field the platform marked non-public.
 *
 * Drops are the storefront's security boundary: a theme is untrusted
 * third-party code that sees precisely what a drop exposes. Our own resources
 * already say which fields are not for publication — `costPerItem` is a
 * merchant's margin, `internalNotes` is what staff wrote about a product,
 * `passwordHash` and `webhookSecret` are credentials — and this rule holds the
 * drops to that declaration rather than to a list kept beside them.
 *
 * Cross-checked against the manifests, so marking a NEW field private
 * automatically protects it. A list maintained here would drift the first time
 * somebody added a private field without thinking about themes, which is
 * exactly the person this rule is for.
 */
export const dropsExposeNothingPrivate = {
  name: 'drops-expose-nothing-private',
  description: 'No drop exposes a field marked private or internal',
  run(sources) {
    const violations = [];

    // Every field any resource marked non-public, by name.
    const forbidden = new Map();
    for (const source of sources) {
      const pattern = /\{\s*name:\s*'(\w+)'[^}]*visibility:\s*'(private|internal)'[^}]*\}/g;
      let match;
      while ((match = pattern.exec(source.text)) !== null) {
        forbidden.set(match[1], `${match[2]} in ${source.relativePath}`);
      }
    }
    if (forbidden.size === 0) return violations;

    /**
     * A drop property is only a leak if it READS the forbidden field.
     *
     * Matching the property name would be wrong in both directions: a drop may
     * legitimately call something `note` while reading a different column, and
     * a drop exposing `costPerItem` under the name `price` is the actual
     * disaster. So the source expression is what gets checked.
     */
    for (const source of sources) {
      if (!/[/\\]storefront[/\\]domain[/\\]drops[/\\]/.test(source.relativePath)) continue;

      /**
       * Comments are blanked before matching, keeping the offsets.
       *
       * A drop file explains which fields it deliberately does NOT expose, and
       * naming one in prose is the correct thing to write. The first version of
       * this rule read the sentence "…about this person. `note` is what staff
       * wrote" as a property read, because a full stop before a word looks
       * exactly like a member access. Blanking rather than removing keeps every
       * reported line number honest.
       */
      const code = source.text
        .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
        .replace(/\/\/[^\n]*/g, (line) => line.replace(/./g, ' '));

      for (const [field, where] of forbidden) {
        // `(row) => row.costPerItem` — a property read, with no space before
        // the name. `foo. bar` is not valid member access anybody writes.
        const read = new RegExp(`\\.${field}\\b`);
        if (!read.test(code)) continue;

        violations.push(
          violation(
            source.relativePath,
            lineOf(code, read.exec(code).index),
            'drops-expose-nothing-private',
            `reads "${field}", which is ${where}. A drop is read by every theme on ` +
              'the platform — if a storefront genuinely needs this, change the ' +
              'field\'s visibility deliberately rather than reaching around it.',
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * An error carries `status`, never `statusCode`.
 *
 * The transport's error handler reads `.status` to decide the response code.
 * An error thrown with `statusCode` instead is not a slightly-wrong error — it
 * falls through to the generic branch and is served as a **500 with its message
 * replaced** by "An unexpected error occurred". The careful 409, 404 or 422
 * simply never reaches the client.
 *
 * Nothing catches this. It type-checks, the unit tests pass because they call
 * the service rather than the route, and the only way to see it is to make the
 * request and read the status. It shipped four times before anyone did: the
 * theme editor's conflict handling, a message triage 404, and both of the
 * domain controller's validation refusals.
 *
 * `reply.statusCode` is Fastify's own and is left alone; so is a declared field
 * that happens to share the name, like a redirect record's.
 */
export const errorsCarryStatus = {
  name: 'errors-carry-status',
  description: 'A thrown error sets `status`, which is what the transport reads',
  run(sources) {
    const violations = [];

    for (const source of sources) {
      /**
       * Anchored on `new Error(`, not on the property name.
       *
       * The first version matched every `statusCode:` in the codebase and
       * reported a redirect record that legitimately HAS one — `seo.ts` builds
       * `{ statusCode: 301 }` as data, and there is nothing wrong with it. A
       * rule that flags correct code is one people learn to skip, so this looks
       * for the shape that actually fails: a status attached to an Error.
       */
      for (const match of source.text.matchAll(/new Error\(/g)) {
        // The object being assigned onto it follows within a short window;
        // anything further away belongs to different code.
        const window = source.text.slice(match.index, match.index + 240);
        const found = /\bstatusCode:/.exec(window);
        if (!found) continue;

        violations.push(
          violation(
            source.relativePath,
            lineOf(source.text, match.index + found.index),
            'errors-carry-status',
            'sets `statusCode` on an error. The transport reads `.status` — with ' +
              'only `statusCode` this is served as a 500 and the message is ' +
              'replaced. Rename it to `status`.',
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * The vendor design system is gone and stays gone.
 *
 * ADR 0006: its licence permits use only for applications that integrate with
 * Shopify, and for stand-alone ones only where they are "dissimilar and
 * visually distinct" from Shopify's own admin — as judged by Shopify. We are a
 * stand-alone competitor whose brief is an exact visual match, so we fail both
 * limbs, and the better we execute the brief the clearer that becomes.
 *
 * The rule exists because the failure mode is a single `pnpm add` by somebody
 * who reasonably believes it is MIT — it is widely described that way, and this
 * repository recorded it that way for weeks. A licence problem cannot rely on
 * everyone remembering.
 *
 * Copying the code into our own package does NOT satisfy this. The licence
 * attaches to the code, not to the package name; a fork with renamed exports is
 * still a derivative work. Replacements are written from our screens' needs,
 * without their source open.
 */
export const noVendorDesignSystem = {
  name: 'no-vendor-design-system',
  description: 'The restricted vendor design system is not imported or depended on (ADR 0006)',
  run(sources) {
    const violations = [];
    const banned = /@shopify\/(polaris|polaris-tokens|polaris-icons)/;

    for (const source of sources) {
      // This file names the packages in order to ban them.
      if (source.relativePath === 'tools/fitness/src/rules.mjs') continue;
      // The ADR quotes the licence and has to name what it is about.
      if (source.relativePath.startsWith('docs/adr/')) continue;

      const match = banned.exec(source.text);
      if (!match) continue;

      violations.push(
        violation(
          source.relativePath,
          lineOf(source.text, match.index),
          'no-vendor-design-system',
          `${match[0]} is licence-restricted and cannot be used here — see ADR 0006`,
        ),
      );
    }
    return violations;
  },
};

/**
 * A statement's parameters must line up with its placeholders.
 *
 * B19-002 was this, and it was invisible for the life of the code. One
 * parameter array `[at, userId]` was shared between a read whose first
 * placeholder was `p(2)` and a write whose first was `p(1)`. Postgres NAMES its
 * parameters — `$2` means the second one — so it was correct there. MySQL
 * renders every placeholder as `?` and binds by POSITION, so the read became
 * `WHERE user_id = <timestamp>`, matched nothing, and the write it guarded
 * never ran. Sessions were never revoked on the database this platform runs
 * on: password reset included, which its own comment calls theatre if other
 * sessions survive.
 *
 * The rule is the invariant that would have caught it: within one call, the
 * placeholder indexes must be exactly 1..n. A statement that starts at `p(2)`
 * is either sharing somebody else's array or has lost a parameter, and both are
 * wrong on a positional driver.
 *
 * Deliberately not a count-matching rule: parameter arrays are often built
 * conditionally, so counting literals produces false alarms — and a rule people
 * learn to ignore protects nothing.
 */
export const boundParametersAreOrdered = {
  name: 'bound-parameters-are-ordered',
  description: 'SQL placeholders in one statement are 1..n — positional drivers bind by order (B19-002)',
  run(sources) {
    const violations = [];

    for (const source of sources) {
      if (!source.relativePath.startsWith('apps/api/src/')) continue;
      if (!source.text.includes('this.p(')) continue;

      const calls = /\.(query|execute)\s*<?[^(]*\(/g;
      let match;
      while ((match = calls.exec(source.text)) !== null) {
        let depth = 1;
        let index = match.index + match[0].length;
        while (index < source.text.length && depth > 0) {
          if (source.text[index] === '(') depth += 1;
          else if (source.text[index] === ')') depth -= 1;
          index += 1;
        }

        const call = source.text.slice(match.index, index);
        const used = [...call.matchAll(/this\.p\((\d+)\)/g)].map((entry) => Number(entry[1]));
        if (used.length === 0) continue;

        const seen = [...new Set(used)].sort((a, b) => a - b);
        const expected = Array.from({ length: Math.max(...seen) }, (_, i) => i + 1);
        if (seen.length === expected.length && seen.every((value, i) => value === expected[i])) {
          continue;
        }

        violations.push(
          violation(
            source.relativePath,
            source.text.slice(0, match.index).split('\n').length,
            'bound-parameters-are-ordered',
            `this statement binds placeholders ${seen.join(', ')} — they must be 1..n. A statement ` +
              'starting above 1 is sharing another statement\'s parameter array, which is correct on ' +
              'Postgres and silently wrong on MySQL, where every placeholder is `?` and binds by ' +
              'position (B19-002: sessions were never revoked)',
          ),
        );
      }
    }

    return violations;
  },
};

export const allRules = [
  errorsCarryStatus,
  platformPermissionsAreOperatorOnly,
  dropsExposeNothingPrivate,
  noDirectLiquid,
  fileHeaders,
  moduleBoundaries,
  layerLaw,
  competitorNames,
  brandingSingleSource,
  coreServicesOnly,
  tenantScope,
  urlSafety,
  noVendorDesignSystem,
  boundParametersAreOrdered,
];

/**
 * Where the raw SQL that is still allowed lives, and until when.
 *
 * Every entry is a file that authored dialect SQL before the Query Adapter
 * existed (ADR 0007 / §4.10, measured 2026-08-10). The list is DATED and only
 * ever shrinks: a batch that touches one of these files moves it onto the
 * adapter and deletes its line — that is §4.10.3's migrate-on-touch, made
 * mechanical rather than remembered.
 *
 * Nothing may be added. A new module or a new statement in an untouched file
 * has an adapter to use, and shipping dialect SQL instead is R30.
 */
/**
 * The SQL layer: the files whose JOB is to author SQL.
 *
 * These are exempt because exempting them is the only coherent position — the
 * adapter that renders statements, the dialects that spell them, the binder
 * that binds them, the guard that reads them and the DDL builder that emits
 * schema cannot themselves go "through the adapter". A rule that flagged them
 * would be a rule everybody learns to ignore.
 *
 * Listed file by file rather than by directory, and that is the whole of
 * B34-005. `core/` used to be excluded WHOLESALE with this same argument, and
 * the argument was true of these six and false of everything beside them:
 * `core/webhooks` is an ordinary repository with 63 hand-built constructs,
 * and `core/platform-state` is two more. They were never measured, never
 * guarded, and would never have been noticed — the exemption a directory-wide
 * rule bought for the adapter was quietly extended to code that merely lives
 * near it.
 */
const SQL_LAYER = new Set([
  'apps/api/src/core/query/builder.ts',
  'apps/api/src/core/query/expression.ts',
  'apps/api/src/core/query/graph.ts',
  'apps/api/src/core/query/model.ts',
  'apps/api/src/core/query/query.ts',
  'apps/api/src/core/database/bind.ts',
  'apps/api/src/core/database/mysql-executor.ts',
  'apps/api/src/core/database/schema-builder.ts',
  'apps/api/src/core/list-engine/dialect.ts',
  'apps/api/src/core/list-engine/query-compiler.ts',
  'apps/api/src/core/tenant-context/query-guard.ts',
  'apps/api/src/core/tenant-context/postgres-rls-context.ts',
  /**
   * Reads `pg_roles` and `pg_tables` to verify that row-level security is
   * actually on. There is no adapter call for "ask Postgres about itself", and
   * the file is engine-specific by its nature rather than by neglect — it
   * exists to check one engine's isolation feature.
   */
  'apps/api/src/core/tenant-context/database-isolation.service.ts',
]);

/**
 * Where this rule looks.
 *
 * It used to be `modules/` alone, which left `auth/` and `storefront/` — 18
 * files and the largest raw-SQL surface on the platform — entirely unguarded.
 * The auth files migrated in Batch 28 had never been protected, so nothing
 * would have stopped a new statement appearing beside them.
 *
 * `core/` joined them in Batch 35, with `SQL_LAYER` above carrying the
 * exemption that used to be granted to the whole directory.
 *
 * `packages/` and `apps/web` joined in Batch 36, closing the unknown B35 left
 * open in writing. They were MEASURED before they were added, because B34-005
 * named five files by hand and the rule then found eight: 347 source files,
 * **zero** authored statements, **zero** dialect tells and **zero** forbidden
 * ORM imports. No debt entries were needed, which is the answer that makes this
 * widen free — and the reason to do it now rather than after somebody has
 * written the first one.
 *
 * The three apparent statements the measurement did surface were accessibility
 * labels, and they are why the detector changed rather than the labels — see
 * `authoredSql` and B36-004.
 */
const GUARDED_AREAS = [
  'apps/api/src/',
  'apps/api/src/core/',
  'apps/api/src/modules/',
  'apps/api/src/auth/',
  'apps/api/src/storefront/',
  'apps/api/src/apps/',
  'apps/api/src/billing/',
  'apps/api/src/functions/',
  'packages/',
  'apps/web/',
];

const RAW_SQL_DEBT = new Set([
  /**
   * Batch 35 — `core/`, measured for the first time (B34-005).
   *
   * None of these is new. They were written before the adapter and were never
   * counted, because `core/` was excluded wholesale on an argument that was
   * only ever true of the SQL layer — see `SQL_LAYER`. Listing them is the
   * coverage widening, not a regression: the `core` counter starts at seven and
   * shrinks from there, exactly as `modules` and `outside` did.
   *
   * B34-005 said five. It was counted by hand and it was wrong — `core/http/
   * generic-list.ts` and `core/dashboard/counting.ts` build SQL through local
   * helpers rather than the `this.q(` shape that count grepped for, which is
   * the argument for measuring with the rule rather than with a person.
   */

  // Migrated, and their lines deleted rather than commented out:
  //   Batch 27 — gift-cards, discounts
  //   Batch 28 — checkout, and the auth cluster (sessions, login flows,
  //              staff, store profile) which never had entries because the
  //              rule covers `modules/` only. See B28-005 for that gap.
  // --- outside modules/, newly GUARDED in Batch 28 -------------------------
  //
  // These are not new debt. They are files that were always raw and were never
  // covered by this rule, so listing them is how the coverage widened without
  // failing the build on day one. Every one is now blocked from growing, and
  // the list only ever shrinks.
]);

/**
 * SQL as AUTHORED — inside a template literal, at a statement position.
 *
 * Two false positives to avoid, both real. The word "UPDATE" in a sentence is
 * prose, not a statement — a comment explaining a past bug must not fail the
 * build. And `<select name="currency_code">` in an HTML template matched a
 * naive `SELECT\s` and listed a Liquid filter as a SQL file.
 *
 * So the keyword has to START the literal or start a line inside it, which is
 * how every statement in this codebase is actually written and is not how
 * either false positive reads.
 */
/**
 * Comments removed, because a comment is not code.
 *
 * This rule finds SQL by scanning backtick spans, and a doc comment that says
 * "a `SELECT *` would leak any column added to the table" contains one — the
 * markdown quoting people write in prose is indistinguishable from a template
 * literal once you are only looking at backticks. It has now produced a false
 * positive twice: Batch 31 reworded a comment to appease it, which is the wrong
 * direction, because it teaches authors to write worse explanations of the very
 * decisions this codebase asks them to explain.
 *
 * Deliberately simple: strip `//` to end of line and `/* … *\/` spans. It can be
 * fooled by a string literal containing a comment marker, which would make the
 * rule slightly more lenient in a case nobody has hit — the failure that
 * mattered was the other direction.
 */
function withoutComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

function authoredSql(text) {
  const found = [];
  /**
   * A bare `SELECT` is not enough, and that is **B36-004**.
   *
   * Widening this rule into `packages/` found three "statements", all of them
   * screen-reader labels: `` `Select all ${resourceName.plural}` `` on a table's
   * check-all box. "Select" is an ordinary English verb and the most natural
   * word for that control, so flagging it would leave an author choosing
   * between an accessible label and a green build — the same tax B35-004
   * removed when the detector stopped reading comments.
   *
   * A SELECT that touches a table has a FROM, and — the part that actually
   * separates code from copy — real SQL writes that FROM in capitals. Every
   * statement in this repository does; the only lowercase "select … from" in
   * the tree is a sentence in a comment about a `<select>` element. Requiring
   * the capital lets `Select a delivery method from the list` through, which a
   * FROM-alone test does not.
   *
   * Two misses are accepted knowingly. A real `SELECT` with no FROM reads no
   * table and carries none of the tenant risk this rule exists for. And SQL
   * authored in lower case would pass — a tripwire on template literals was
   * never a proof, `platform dialect:check` is what executes statements against
   * a real server, and the cost of the alternative is authors rewording
   * accessible labels to please a regular expression.
   *
   * The other three shapes stay case-INSENSITIVE and are listed separately for
   * exactly that reason. "insert into", "update … set" and "delete from" are
   * not phrases that appear in interface copy, so they need neither the FROM
   * nor the capitals, and folding all four into one expression would have
   * quietly relaxed three of them to buy the fix for one.
   */
  const statements = [
    /(^|\n)\s*SELECT\s[\s\S]*?\sFROM\s/,
    /(^|\n)\s*(INSERT\s+INTO\s|UPDATE\s+\S+\s+SET|DELETE\s+FROM\s)/i,
  ];

  for (const match of withoutComments(text).matchAll(/`([^`]*)`/gs)) {
    const body = match[1];
    if (statements.some((pattern) => pattern.test(body))) {
      found.push(body.trim().slice(0, 60).replace(/\s+/g, ' '));
    }
  }
  return found;
}

/** The dialect tells: spellings only one engine understands. */
const DIALECT_TELLS = [
  ['CURRENT_TIMESTAMP', 'a MySQL timestamp spelling — use the adapter’s now()'],
  ['quoteIdentifier(', 'quoting by hand — the adapter quotes'],
  ['new Binder(', 'binding by hand — the adapter binds'],
  ['ILIKE', 'a Postgres-only operator — use whereContains'],
];

export const moduleSqlGoesThroughAdapter = {
  name: 'module-sql-goes-through-adapter',
  description: 'Module repositories use the Query Adapter, not dialect SQL (§4.10 / R30)',
  run(sources) {
    const violations = [];

    for (const source of sources) {
      const path = source.relativePath;
      if (!GUARDED_AREAS.some((area) => path.startsWith(area))) continue;
      if (path.includes('/tests/')) continue;
      if (SQL_LAYER.has(path)) continue;
      if (RAW_SQL_DEBT.has(path)) continue;

      for (const statement of authoredSql(source.text)) {
        violations.push(
          violation(
            path,
            1,
            'module-sql-goes-through-adapter',
            `this module authors SQL — "${statement}…". Use the Query Adapter ` +
              '(core/query): it binds parameters in textual order, quotes for the ' +
              'running dialect, injects the tenant predicate, and orders SET ' +
              'assignments so MySQL agrees with Postgres. Dialect SQL in a module ' +
              'is what produced B19-002 and B26-002 (§4.10 / ADR 0007)',
          ),
        );
      }

      for (const [tell, why] of DIALECT_TELLS) {
        if (source.text.includes(tell)) {
          violations.push(
            violation(path, 1, 'module-sql-goes-through-adapter', `"${tell}" — ${why} (§4.10)`),
          );
        }
      }
    }

    return violations;
  },
};

/**
 * The debt list only shrinks.
 *
 * A rule about a rule, and worth the twenty lines: an allowlist nobody checks
 * grows, and a growing allowlist is indistinguishable from having no rule. This
 * fails if an entry names a file that no longer authors SQL — which means
 * somebody migrated it and left the line behind, and the next person to add SQL
 * there would be silently permitted.
 */
/**
 * Today's debt, split.
 *
 * Batch 28 widened this rule from `modules/` to six areas, which took the
 * allowlist from 15 entries to 32 — and a single total made that read as debt
 * doubling when it was coverage tripling. Two counters cannot tell that lie:
 * one says how much is left inside modules, the other how much outside, and
 * both only ever go down.
 */
/**
 * Today's debt, split three ways.
 *
 * `core` is its own number rather than folded into `outside`, for the reason
 * Batch 29 split the first two: a coverage widen that lands in one bucket must
 * not read as a regression in another. Batch 35 brought `core/` into scope and
 * the files it found were **already there** — the counter went from measuring
 * part of the codebase to measuring more of it, which is progress that looks
 * exactly like debt if the number is a single total.
 *
 * All three shrink only.
 */
export function rawSqlDebtCounts() {
  let modules = 0;
  let core = 0;
  let outside = 0;
  for (const path of RAW_SQL_DEBT) {
    if (path.startsWith('apps/api/src/modules/')) modules += 1;
    else if (path.startsWith('apps/api/src/core/')) core += 1;
    else outside += 1;
  }
  return { modules, core, outside, total: modules + core + outside };
}

export const rawSqlDebtIsCurrent = {
  name: 'raw-sql-debt-is-current',
  description: 'The raw-SQL allowlist names only files that still need it (§4.10.3)',
  run(sources) {
    const byPath = new Map(sources.map((source) => [source.relativePath, source]));
    const violations = [];

    for (const path of RAW_SQL_DEBT) {
      const source = byPath.get(path);
      if (!source) {
        violations.push(
          violation(path, 1, 'raw-sql-debt-is-current', 'this file is gone — remove its debt entry'),
        );
        continue;
      }
      const stillRaw =
        authoredSql(source.text).length > 0 ||
        DIALECT_TELLS.some(([tell]) => source.text.includes(tell));

      if (!stillRaw) {
        violations.push(
          violation(
            path,
            1,
            'raw-sql-debt-is-current',
            'this file no longer authors SQL — delete its line from RAW_SQL_DEBT so the ' +
              'next statement written here is caught rather than permitted. ' +
              `Debt today: ${rawSqlDebtCounts().modules} in modules, ` +
              `${rawSqlDebtCounts().core} in core, ` +
              `${rawSqlDebtCounts().outside} outside — all three only ever shrink`,
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * The query builders and ORMs this platform does not use (§4.10 / ADR 0007 / R30).
 *
 * `sequelize` and `mikro-orm` are here alongside the five the ADR names, because
 * the decision is "we own our query layer", not "we avoid those five brands".
 */
const FORBIDDEN_DATA_PACKAGES = [
  'knex',
  'kysely',
  'prisma',
  '@prisma/client',
  'drizzle-orm',
  'typeorm',
  'sequelize',
  '@mikro-orm/core',
  'mikro-orm',
];

/**
 * Nobody adopts an ORM without deciding to (§4.10 / ADR 0007 / **R30**).
 *
 * **B36-005.** This guarantee has been re-stated in every batch hand-off since
 * Batch 31 and verified each time by running `pnpm why knex kysely prisma
 * drizzle typeorm` by hand. That is a habit, not a law: it holds exactly as long
 * as somebody remembers to run it, and it was never going to survive the batch
 * where somebody did not.
 *
 * Two surfaces, because they fail at different times. A DEPENDENCY appears the
 * moment somebody runs `pnpm add`, before a line of code uses it, which is the
 * cheapest possible moment to have the conversation. An IMPORT catches the case
 * where a package arrives transitively or a workspace manifest is edited by
 * hand.
 *
 * The rule is not that these packages are bad — several are excellent. It is
 * that the platform owns a query adapter deliberately (ADR 0007), and adding a
 * second way to reach the database is an architectural decision that belongs in
 * a diff somebody argued about, not in a lockfile.
 */
export const noExternalQueryBuilder = {
  name: 'no-external-query-builder',
  description: 'No ORM or query builder — the platform owns its adapter (§4.10 / ADR 0007 / R30)',
  run(sources) {
    const violations = [];

    for (const source of sources) {
      for (const specifier of extractImports(source.text)) {
        const bare = specifier.startsWith('.')
          ? null
          : FORBIDDEN_DATA_PACKAGES.find(
              (name) => specifier === name || specifier.startsWith(`${name}/`),
            );
        if (!bare) continue;

        violations.push(
          violation(
            source.relativePath,
            lineOf(source.text, source.text.indexOf(specifier)),
            'no-external-query-builder',
            `imports "${specifier}". The platform owns its query layer (core/query, ` +
              'ADR 0007): it binds parameters in textual order, quotes for the running ' +
              'dialect and injects the tenant predicate. A second route to the database ' +
              'is a decision to argue in a diff, not to arrive in a lockfile (R30)',
          ),
        );
      }
    }

    /**
     * The manifests, read from disk rather than from `sources`, because
     * `package.json` is not a source extension — and it is the file that
     * changes first when somebody adopts one of these.
     */
    for (const manifestPath of WORKSPACE_MANIFESTS) {
      let manifest;
      try {
        manifest = JSON.parse(readFileSync(new URL(`../../../${manifestPath}`, import.meta.url), 'utf8'));
      } catch {
        // A workspace that has moved or gone is not this rule's business to
        // report — `pnpm` will say so far more clearly.
        continue;
      }

      const declared = {
        ...(manifest.dependencies ?? {}),
        ...(manifest.devDependencies ?? {}),
        ...(manifest.optionalDependencies ?? {}),
      };

      for (const name of FORBIDDEN_DATA_PACKAGES) {
        if (!(name in declared)) continue;
        violations.push(
          violation(
            manifestPath,
            1,
            'no-external-query-builder',
            `declares "${name}" as a dependency. The platform owns its query layer ` +
              '(core/query, ADR 0007) — adopting a builder is an architectural change ' +
              'that needs an ADR, not a package install (R30)',
          ),
        );
      }
    }

    return violations;
  },
};

/** Every workspace whose dependencies this rule reads. */
const WORKSPACE_MANIFESTS = [
  'package.json',
  'apps/api/package.json',
  'apps/web/package.json',
  'packages/config/package.json',
  'packages/contracts/package.json',
  'packages/ui/package.json',
  'tools/fitness/package.json',
  'tools/platform-cli/package.json',
];

/** Where the admin's translation catalogues live. `en` is the complete one. */
const I18N_DIR = 'packages/ui/src/i18n';
const BASE_CATALOGUE = `${I18N_DIR}/en.ts`;

/**
 * The SHOPPER's catalogue, which is a different table for a different audience
 * (**B67-002**).
 *
 * The platform-rendered checkout is not the admin and not a theme: it is served
 * by the API, which cannot import the React admin bundle for a string table.
 * So it has its own `EN`/`FR` in one file — and this rule, which knew about
 * exactly one catalogue, reported all forty-nine of its keys as missing.
 *
 * Taught rather than exempted, for the reason B56-003 and B62-002 give: an
 * allowlist entry would hide the next real violation on the same page. A file
 * that reaches for `shopperMessage` is checked against THIS table; everything
 * else is still checked against the admin's.
 */
const SHOPPER_CATALOGUE = 'apps/api/src/storefront/application/shopper-messages.ts';

/** The keys a catalogue file defines, as `'some.key':` at one indent level. */
function catalogueKeys(text) {
  return new Set([...text.matchAll(/^\s{2}'([a-zA-Z0-9._]+)':/gm)].map((match) => match[1]));
}

/**
 * Every translation key a screen asks for exists (§4.9.1 / **R20**).
 *
 * **B37-002.** `createTranslator` ends its fallback chain by returning the KEY
 * itself, which is the right behaviour — a screen rendering
 * `orders.filters.payment` is visibly broken, where a screen rendering nothing
 * looks finished. But "visibly broken" still means shipped, and it is only
 * visible to somebody who happens to open that screen in that state.
 *
 * `en` is the locale the chain is defined to end at, so a key missing THERE is
 * a raw identifier on a merchant's screen in every language. That is what this
 * checks. Measured before it was written, the way B35-001 says to: **410 `t()`
 * calls with a literal key, 512 keys defined, 0 missing** — so this is added at
 * zero cost, which is the only cheap moment to add a rule.
 *
 * The reverse direction is checked too: a key defined in another locale but not
 * in `en` is a translation of something that no longer exists, which is how a
 * rename leaves a catalogue quietly carrying dead weight.
 *
 * What it deliberately does NOT check is whether every locale is complete.
 * French is at 351 of 512 keys, and a rule failing on that would either block
 * the build or invite somebody to machine-fill 161 strings to make it green —
 * both worse than the honest gap. Untranslated keys fall through to English by
 * design; a MISSING key falls through to nothing.
 */
export const translationKeysResolve = {
  name: 'translation-keys-resolve',
  description: 'Every t() key exists in the base catalogue (§4.9.1 / R20)',
  run(sources) {
    const violations = [];

    const base = sources.find((source) => source.relativePath === BASE_CATALOGUE);
    if (!base) {
      return [
        violation(BASE_CATALOGUE, 1, 'translation-keys-resolve', 'the base catalogue is missing'),
      ];
    }

    const defined = catalogueKeys(base.text);

    /**
     * The shopper catalogue's own `EN` block — the base its readers fall back
     * to, exactly as `en.ts` is the admin's.
     */
    const shopper = sources.find((source) => source.relativePath === SHOPPER_CATALOGUE);
    const shopperDefined = shopper
      ? catalogueKeys((/const EN: Catalogue = \{[\s\S]*?\n\};/.exec(shopper.text) ?? [''])[0])
      : new Set();

    for (const source of sources) {
      // The catalogues themselves, and the translator that reads them, are
      // where keys are DEFINED and described — not where they are asked for.
      if (source.relativePath.startsWith(I18N_DIR)) continue;
      if (source.relativePath === SHOPPER_CATALOGUE) continue;

      /**
       * Which table this file's `t()` resolves against. A page that imports
       * `shopperMessage` is talking to a shopper, and its keys live in the
       * shopper catalogue rather than in the admin's.
       */
      const usesShopper = source.text.includes('shopperMessage');
      const table = usesShopper ? shopperDefined : defined;
      const catalogue = usesShopper ? SHOPPER_CATALOGUE : BASE_CATALOGUE;

      for (const match of source.text.matchAll(/\bt\(\s*['"`]([a-zA-Z0-9._]+)['"`]/g)) {
        const key = match[1];
        if (table.has(key)) continue;

        violations.push(
          violation(
            source.relativePath,
            lineOf(source.text, match.index),
            'translation-keys-resolve',
            `asks for the translation key "${key}", which ${catalogue} does not define. ` +
              'The fallback chain ends at `en` and returns the key itself, so this renders the ' +
              'raw identifier on a merchant\'s screen in every language (§4.9.1 / R20)',
          ),
        );
      }
    }

    /**
     * A translation with nothing left to translate.
     *
     * Harmless to a user and a reliable sign that a key was renamed and one
     * catalogue was not brought along — which is exactly the state in which the
     * next rename silently drops a real string.
     */
    for (const source of sources) {
      if (!source.relativePath.startsWith(`${I18N_DIR}/`)) continue;
      if (source.relativePath === BASE_CATALOGUE) continue;
      if (!/\/[a-z]{2}(-[A-Z]{2})?\.ts$/.test(source.relativePath)) continue;

      for (const key of catalogueKeys(source.text)) {
        if (defined.has(key)) continue;
        violations.push(
          violation(
            source.relativePath,
            1,
            'translation-keys-resolve',
            `translates "${key}", which no longer exists in ${BASE_CATALOGUE} — remove it, or ` +
              'restore the key it was translating',
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * §4.11.2 / **R33** — the hook tier boundary, and the closed vocabularies.
 *
 * Two things this codebase must not grow, both of which are cheap to add by
 * accident and expensive to discover:
 *
 * **A partner-tier in-process registration.** `hooks.register({ tier:
 * 'partner' })` anywhere in the API is a package asking to run inside the
 * platform's transaction. The engine refuses it at runtime; this refuses it at
 * review, because "the engine would have caught it" is only true for code paths
 * somebody executed.
 *
 * **A hook key that opens a core status set.** `applyFilters('order.statuses',
 * …)` is the mistake the reference content platform made — a handler inventing or deleting a code
 * that reports, transitions, facets, i18n and every installed app depend on.
 * The merchant pain is real and DeserveFirst answers it with a store-configured
 * workflow vocabulary shown alongside the core status (§4.11.3), not with an
 * open filter.
 *
 * Measured before it was written, the way B35-001 asks: **1 `register(` call
 * site in `apps/api/src`, 0 partner-tier, 0 status-shaped keys** — so this is
 * added at zero cost, which is the only cheap moment to add a rule.
 */
export const hookTiersAndVocabularies = {
  name: 'hook-tiers-and-vocabularies',
  description: 'No partner-tier in-process hooks, no core-status filters (§4.11.2 / R33)',
  run(sources) {
    const violations = [];

    for (const source of sources) {
      if (!source.relativePath.startsWith('apps/api/src/')) continue;
      // The engine and its own tests name both shapes on purpose: one to refuse
      // them, the others to prove the refusal.
      if (source.relativePath.includes('/hooks/')) continue;
      if (source.relativePath.includes('/tests/')) continue;

      const lines = source.text.split('\n');
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;

        if (/tier:\s*['"]partner['"]/.test(line)) {
          violations.push(
            violation(
              source.relativePath,
              index + 1,
              'hook-tiers-and-vocabularies',
              'registers a partner-tier hook in process — partner extensions run through ' +
                'Functions, UI extensions, webhooks and metafields (§4.11.2 / R33)',
            ),
          );
        }

        const fired = /(?:applyFilters|doAction)\(\s*['"]([^'"]+)['"]/.exec(line);
        if (fired && !fired[1].includes('.presentation.') && /\b(status|statuses|state|states|kinds?|methods?)\b/i.test(fired[1])) {
          violations.push(
            violation(
              source.relativePath,
              index + 1,
              'hook-tiers-and-vocabularies',
              `fires "${fired[1]}" — a core vocabulary is not a filterable list (§4.11.3 / R31 / R33). ` +
                'Presentation over a known set is allowed; inventing or removing codes is not',
            ),
          );
        }
      }
    }

    return violations;
  },
};

/**
 * A pattern somebody else wrote runs in one library, reached through one file.
 *
 * It has a single maintainer, so it must be easy to exchange. And its option
 * for look-behinds is where it was not linear (CVE-2026-116795), so nobody
 * switches that on.
 */
export const patternEngineHasOneDoor = {
  name: 'pattern-engine-one-door',
  description: 'Only bounded-pattern.ts imports the pattern library, and look-behinds stay off',
  run(sources) {
    const door = 'apps/api/src/core/entity-toolkit/bounded-pattern.ts';
    const violations = [];
    for (const source of sources) {
      if (source.relativePath.startsWith('tools/fitness/')) continue;
      if (source.relativePath !== door && extractImports(source.text).some((name) => /^re2js(\/|$)/.test(name))) {
        violations.push(violation(source.relativePath, lineOf(source.text, source.text.indexOf('re2js')), 'pattern-engine-one-door', `import from ${door} instead of the library`));
      }
      const flag = source.text.indexOf('LOOKBEHINDS');
      if (flag >= 0) violations.push(violation(source.relativePath, lineOf(source.text, flag), 'pattern-engine-one-door', 'look-behinds are not linear and stay off'));
    }
    return violations;
  },
};
