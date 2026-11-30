export function readAloud(root: HTMLElement): string {
  const clone: HTMLElement = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[aria-hidden="true"]').forEach((node: Element): void => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function timesRead(root: HTMLElement, phrase: string): number {
  return readAloud(root).split(phrase).length - 1;
}
