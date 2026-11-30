/** Minimal CSV writer: quotes anything that contains a comma, quote or newline. */
const escapeCell = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  return [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');
}

/** A UTF-8 BOM keeps Excel from mangling names with non-ASCII characters. */
export const withBom = (csv: string): string => `\uFEFF${csv}`;
