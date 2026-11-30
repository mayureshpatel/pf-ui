/**
 * Test helper (PF-1000): the text a screen reader's virtual cursor reads in `root`, line by line in
 * browse mode. Anything marked `aria-hidden="true"` is skipped; visually hidden (`sr-only`) text is
 * read, so it counts.
 */
export function readAloud(root: HTMLElement): string {
  const clone: HTMLElement = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[aria-hidden="true"]').forEach((node: Element): void => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** How many times `phrase` is read in `root`; a message shown and announced should be read once. */
export function timesRead(root: HTMLElement, phrase: string): number {
  return readAloud(root).split(phrase).length - 1;
}
