export function focusAfterClear(root: HTMLElement): void {
  const touch: boolean = window.matchMedia('(pointer: coarse)').matches;
  const target: HTMLElement | null = touch
    ? root.querySelector<HTMLElement>('[data-focus-results]')
    : root.querySelector<HTMLInputElement>('input[type="search"]');
  target?.focus();
}
