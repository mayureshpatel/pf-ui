import { Injectable, signal, WritableSignal } from '@angular/core';

const DARK_MODE_KEY = 'pf_dark_mode';
const THEME_KEY = 'pf_theme';
const DARK_MODE_CLASS = 'my-app-dark';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export type ThemeMode = 'light' | 'dark' | 'system';

const isMode = (value: unknown): value is ThemeMode =>
  value === 'light' || value === 'dark' || value === 'system';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  readonly isDarkMode: WritableSignal<boolean> = signal(
    document.documentElement.classList.contains(DARK_MODE_CLASS),
  );
  readonly mode: WritableSignal<ThemeMode> = signal(this.savedMode());

  constructor() {
    this.deviceQuery()?.addEventListener('change', (): void => {
      if (this.mode() === 'system') this.apply();
    });
  }

  setMode(mode: ThemeMode): void {
    this.mode.set(mode);
    this.apply();
    try {
      localStorage.setItem(THEME_KEY, mode);
      localStorage.setItem(DARK_MODE_KEY, String(this.isDarkMode()));
    } catch {}
  }

  setDarkMode(enabled: boolean): void {
    this.setMode(enabled ? 'dark' : 'light');
  }

  private apply(): void {
    const mode: ThemeMode = this.mode();
    const dark: boolean =
      mode === 'system' ? (this.deviceQuery()?.matches ?? false) : mode === 'dark';
    document.documentElement.classList.toggle(DARK_MODE_CLASS, dark);
    this.isDarkMode.set(dark);
  }

  private deviceQuery(): MediaQueryList | null {
    return typeof matchMedia === 'function' ? matchMedia(DARK_QUERY) : null;
  }

  private savedMode(): ThemeMode {
    try {
      const saved: string | null = localStorage.getItem(THEME_KEY);
      if (isMode(saved)) return saved;
      const legacy: string | null = localStorage.getItem(DARK_MODE_KEY);
      if (legacy === 'true') return 'dark';
      if (legacy === 'false') return 'light';
    } catch {}
    return 'system';
  }
}
