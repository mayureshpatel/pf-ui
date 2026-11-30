export const BULK_MAX_GROUPS = 50;
export const BULK_MAX_NAMES = 300;
export const BULK_MAX_NAME_LENGTH = 50;

export function parseNames(text: string | null | undefined): string[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((line: string): string => line.trim())
    .filter((line: string): boolean => line !== '');
}

export function overLongNames(names: string[], max: number = BULK_MAX_NAME_LENGTH): string[] {
  return names.filter((name: string): boolean => name.length > max);
}

export function preview(value: string, max = 30): string {
  return value.length > max ? `${value.slice(0, max)}...` : value;
}

export function categoryCount(count: number): string {
  return `${count} ${count === 1 ? 'category' : 'categories'}`;
}
