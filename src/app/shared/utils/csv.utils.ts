function escapeCsvField(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function toCsv(rows: string[][]): string {
  return rows.map((row: string[]): string => row.map(escapeCsvField).join(',')).join('\r\n');
}

const UTF8_BOM = String.fromCharCode(0xfeff);

export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([UTF8_BOM, csvContent], { type: 'text/csv;charset=utf-8;' });
  const url: string = URL.createObjectURL(blob);

  const link: HTMLAnchorElement = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}
