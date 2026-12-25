/**
 * Auth · infrastructure/json-array.ts
 * A JSON column that holds a list of words, whichever way the driver gives it.
 * Layer: infrastructure.
 */

export function parseJsonArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}
