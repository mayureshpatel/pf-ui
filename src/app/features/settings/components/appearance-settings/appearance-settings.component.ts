import { ChangeDetectionStrategy, Component, inject, signal, WritableSignal } from '@angular/core';
import { ThemeMode, ThemeService } from '@core/services/theme.service';

interface ThemeOption {
  mode: ThemeMode;
  label: string;
  hint: string;
}

const OPTIONS: ThemeOption[] = [
  { mode: 'light', label: 'Light', hint: 'Always light' },
  { mode: 'dark', label: 'Dark', hint: 'Always dark' },
  { mode: 'system', label: 'System', hint: 'Matches your device' },
];

@Component({
  selector: 'app-appearance-settings',
  standalone: true,
  templateUrl: './appearance-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppearanceSettingsComponent {
  protected readonly theme: ThemeService = inject(ThemeService);
  protected readonly options: ThemeOption[] = OPTIONS;

  protected readonly announcement: WritableSignal<string> = signal('');

  protected choose(mode: ThemeMode): void {
    this.theme.setMode(mode);
    const label: string = OPTIONS.find((o: ThemeOption) => o.mode === mode)?.label ?? mode;
    this.announcement.set(`Theme set to ${label}.`);
  }
}
