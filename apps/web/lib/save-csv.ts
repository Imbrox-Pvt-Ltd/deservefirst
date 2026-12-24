/**
 * Web · lib/save-csv.ts
 * A text saved as a file by the browser, for a spreadsheet to open.
 * Layer: web/lib.
 */

/** Without this mark a spreadsheet reads UTF-8 as the computer's old encoding, and accents break. */
const UTF8_MARK = '\ufeff';

export function saveCsv(csv: string, name: string): void {
  const url = URL.createObjectURL(new Blob([UTF8_MARK, csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
