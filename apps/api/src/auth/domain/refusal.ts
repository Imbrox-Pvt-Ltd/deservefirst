/**
 * Auth · domain/refusal.ts
 * A refusal a person can act on: English for a log, and the catalogue key and
 * values a screen says it with in their own language.
 * Layer: domain (pure).
 */

export class AuthRuleError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
    readonly reason?: string,
    readonly params?: Readonly<Record<string, string | number>>,
  ) {
    super(detail);
    this.name = 'AuthRuleError';
  }
}
