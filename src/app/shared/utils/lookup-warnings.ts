export class LookupWarnings {
  private readonly held = new Map<string, () => void>();

  constructor(
    private readonly warn: (message: string) => void,
    private readonly listLoaded: () => boolean,
  ) {}

  fail(message: string, reload: () => void): void {
    this.held.set(message, reload);
    this.flush();
  }

  flush(): void {
    if (!this.listLoaded()) {
      return;
    }
    const messages: string[] = [...this.held.keys()];
    this.held.clear();
    messages.forEach((message: string): void => this.warn(message));
  }

  retry(): void {
    const reloads: (() => void)[] = [...this.held.values()];
    this.held.clear();
    reloads.forEach((reload: () => void): void => reload());
  }
}
