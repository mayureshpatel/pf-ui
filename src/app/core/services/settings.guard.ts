import { Injectable } from '@angular/core';

interface UnsavedWork {
  dirty: () => boolean;
  saving: () => boolean;
}

@Injectable()
export class SettingsGuard {
  private work: UnsavedWork | null = null;

  register(dirty: () => boolean, saving: () => boolean = (): boolean => false): void {
    this.work = { dirty, saving };
  }

  unregister(dirty: () => boolean): void {
    if (this.work?.dirty === dirty) this.work = null;
  }

  dirty(): boolean {
    return this.work?.dirty() ?? false;
  }

  losesEdits(): boolean {
    return this.dirty() && !this.work?.saving();
  }
}
