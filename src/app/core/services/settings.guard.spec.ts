import { describe, expect, it } from 'vitest';
import { SettingsGuard } from './settings.guard';

describe('SettingsGuard', () => {
  it('has no unsaved changes until a page registers', () => {
    expect(new SettingsGuard().dirty()).toBe(false);
  });

  it('asks the registered page each time', () => {
    const guard = new SettingsGuard();
    let unsaved = false;
    guard.register(() => unsaved);
    expect(guard.dirty()).toBe(false);
    unsaved = true;
    expect(guard.dirty()).toBe(true);
  });

  it('loses no edits while they are being saved, though they are still unsaved', () => {
    const guard = new SettingsGuard();
    let saving = false;
    guard.register(
      () => true,
      () => saving,
    );
    expect(guard.losesEdits()).toBe(true);
    saving = true;
    expect(guard.losesEdits()).toBe(false);
    expect(guard.dirty()).toBe(true);
  });

  it('forgets a page that unregisters', () => {
    const guard = new SettingsGuard();
    const check = (): boolean => true;
    guard.register(check);
    guard.unregister(check);
    expect(guard.dirty()).toBe(false);
  });

  it('keeps the newer page when an older one unregisters late', () => {
    const guard = new SettingsGuard();
    const older = (): boolean => false;
    const newer = (): boolean => true;
    guard.register(older);
    guard.register(newer);
    guard.unregister(older);
    expect(guard.dirty()).toBe(true);
  });
});
