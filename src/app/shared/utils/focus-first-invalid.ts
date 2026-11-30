export function focusFirstInvalid(root: HTMLElement): void {
  const invalid: HTMLElement | undefined = Array.from(
    root.querySelectorAll<HTMLElement>('.ng-invalid'),
  ).find((element: HTMLElement): boolean => element.tagName !== 'FORM');
  if (!invalid) return;
  const target: HTMLElement | null = invalid.matches('input, button, textarea, select')
    ? invalid
    : invalid.querySelector<HTMLElement>('input, [role="combobox"], button');
  target?.focus();
}
