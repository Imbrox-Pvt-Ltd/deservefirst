/**
 * Core · entity-toolkit/bulk-operations.ts
 * Reading a CSV a merchant hands us, and writing one cell of the ones we give.
 *
 * **B43-005, resolved.** This file used to describe three features: CSV import,
 * CSV export, and a background bulk-operation runner with progress. Two of them
 * did not exist. `buildCsv`, `toCsvRow`, `toCsvValue` and `exportHeaders` had no
 * caller because no route serves a CSV out; `BulkOperation`, `BulkSelection`,
 * `BULK_INLINE_THRESHOLD` and `shouldRunInBackground` had no caller because
 * there is no background bulk runner — `JobRunner` schedules by cron and cannot
 * express "this file, once". Measured at Batch 43: **six exported functions, no
 * callers, no tests.**
 *
 * They are gone rather than kept "for when we need them". A toolkit that
 * exports a `BulkOperation` with `processedCount` and `startedAt` is a toolkit
 * telling the next reader that bulk operations are a thing this platform does,
 * and the next reader builds a progress bar over it. That is B31-004 and
 * B40-005 — a tested-looking capability nothing calls — and the fix for those
 * was never to add a caller in a hurry. Git has them the day an export route or
 * a one-off runner is real.
 *
 * What is left is the half that Batch 44's catalog import actually uses, and it
 * now has tests. Hand-rolled rather than a dependency because the rules are
 * small and exact, and a package here would be a supply-chain risk for forty
 * lines.
 * Layer: core.
 */

/**
 * One quoted cell, safe to open in a spreadsheet.
 *
 * A cell that starts like a formula is run as one, and what is in it may be a
 * stranger's. The apostrophe makes it text.
 */
export function csvCell(value: string): string {
  return `"${(/^[=+\-@\t\r\n＝＋－＠]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
}

/**
 * Parses one CSV line, honouring quoted fields containing commas and quotes.
 *
 * Splitting on comma is the classic import bug — a product described as
 * "Blue, large" silently becomes two columns, and every column after it shifts
 * by one, so the price ends up in the vendor field and nothing errors.
 */
export function parseCsvLine(line: string, separator = ','): string[] {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (inQuotes) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === separator) {
      values.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  values.push(current);
  return values;
}

export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = splitCsvLines(text).filter((line) => line.trim().length > 0);
  const [headerLine, ...rest] = lines;
  if (!headerLine) return { headers: [], rows: [] };

  const headers = parseCsvLine(headerLine).map((header) => header.trim());
  /**
   * A cell costs its row at least a comma, so a file never has more cells than
   * characters. One that would is a wide header over rows with nothing in them,
   * and filling those in took minutes for a megabyte.
   */
  if (headers.length * rest.length > Math.max(text.length * 2, 100_000)) {
    throw Object.assign(
      new Error('The first row of that file names far more columns than its rows have.'),
      { status: 422, code: 'validation_failed', reason: 'error.csvColumns' },
    );
  }
  const rows = rest.map((line) => {
    const values = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? '';
    });
    return row;
  });

  return { headers, rows };
}

/** Splits on newlines that are not inside a quoted field. A blank line stays, so that lines keep their numbers. */
export function splitCsvLines(text: string): string[] {
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
    } else if (!inQuotes && (char === '\n' || char === '\r')) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      lines.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}
