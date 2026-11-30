import { Injectable } from '@angular/core';

@Injectable()
export class SettingsGuard {
  private check: (() => boolean) | null = null;

  register(check: () => boolean): void {
    this.check = check;
  }

  unregister(check: () => boolean): void {
    if (this.check === check) this.check = null;
  }

  dirty(): boolean {
    return this.check?.() ?? false;
  }
}
