/** CSV writing (RFC 4180) with spreadsheet formula-injection protection. */

const FORMULA_START = /^[=+\-@\t\r]/;

/** Quote a cell for CSV, neutralising values a spreadsheet would run as a formula. */
export function escapeCell(value: string | number | boolean | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (typeof value === 'string' && FORMULA_START.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  return rows.map((r) => r.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}
