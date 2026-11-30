import {
  ChangeDetectionStrategy,
  Component,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SettingsSection } from '../../utils/settings-helpers';

interface NavItem {
  key: SettingsSection | 'merchant-rules';
  label: string;
  icon: string;
  moved?: { path: string; params: Record<string, string>; where: string };
}

@Component({
  selector: 'app-settings-nav',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './settings-nav.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsNavComponent {
  readonly section: InputSignal<SettingsSection> = input.required<SettingsSection>();
  readonly sectionChange: OutputEmitterRef<SettingsSection> = output<SettingsSection>();

  protected readonly items: NavItem[] = [
    { key: 'appearance', label: 'Appearance', icon: 'pi-palette' },
    { key: 'rules', label: 'Category rules', icon: 'pi-filter' },
    {
      key: 'merchant-rules',
      label: 'Merchant rules',
      icon: 'pi-shop',
      moved: { path: '/merchants', params: { view: 'rules' }, where: 'on Merchants' },
    },
    { key: 'tags', label: 'Tags', icon: 'pi-hashtag' },
  ];
  protected readonly itemClass: string =
    'flex w-full cursor-pointer items-center gap-2 rounded-full border px-4 py-2.5 text-left text-sm whitespace-nowrap min-h-11 lg:rounded-xl';
  protected readonly idleClass: string =
    'border-surface-200 bg-surface-0 hover:bg-surface-100 dark:border-surface-700 dark:bg-surface-900 dark:hover:bg-surface-800';
  protected readonly activeClass: string =
    'border-primary-700 bg-primary-50 font-semibold text-primary-700 dark:border-primary-400 dark:bg-primary-950 dark:text-primary-400';

  protected sectionOf(item: NavItem): SettingsSection {
    return item.key as SettingsSection;
  }
}
