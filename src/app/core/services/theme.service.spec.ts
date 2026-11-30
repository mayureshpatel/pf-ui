import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    document.documentElement.classList.remove('my-app-dark');
    localStorage.removeItem('pf_dark_mode');
    localStorage.removeItem('pf_theme');
  });

  it('should read the initial value from the DOM class, not assume light mode', () => {
    document.documentElement.classList.add('my-app-dark');

    const service = new ThemeService();

    expect(service.isDarkMode()).toBe(true);
  });

  it('should default to false when the DOM class is absent', () => {
    const service = new ThemeService();

    expect(service.isDarkMode()).toBe(false);
  });

  it('should add the my-app-dark class and persist true when enabling dark mode', () => {
    const service = new ThemeService();

    service.setDarkMode(true);

    expect(document.documentElement.classList.contains('my-app-dark')).toBe(true);
    expect(localStorage.getItem('pf_dark_mode')).toBe('true');
    expect(service.isDarkMode()).toBe(true);
  });

  it('should remove the my-app-dark class and persist false when disabling dark mode', () => {
    document.documentElement.classList.add('my-app-dark');
    const service = new ThemeService();

    service.setDarkMode(false);

    expect(document.documentElement.classList.contains('my-app-dark')).toBe(false);
    expect(localStorage.getItem('pf_dark_mode')).toBe('false');
    expect(service.isDarkMode()).toBe(false);
  });

  it('should save the mode and follow the device for System', () => {
    const service = new ThemeService();

    service.setMode('system');

    expect(localStorage.getItem('pf_theme')).toBe('system');
    expect(service.mode()).toBe('system');
    expect(service.isDarkMode()).toBe(matchMedia('(prefers-color-scheme: dark)').matches);
  });

  it('should read an older pf_dark_mode choice when no pf_theme was saved', () => {
    localStorage.setItem('pf_dark_mode', 'true');

    const service = new ThemeService();

    expect(service.mode()).toBe('dark');
  });

  it('should still change the theme when storage refuses the write', () => {
    const service = new ThemeService();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    service.setMode('dark');

    expect(service.isDarkMode()).toBe(true);
    spy.mockRestore();
  });
});
