import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  computed,
  inject,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AvatarModule } from 'primeng/avatar';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { MenuItem } from 'primeng/api';
import { AuthService } from '@core/auth/auth.service';
import { ReviewCountService } from '@core/services/review-count.service';
import { Tooltip } from 'primeng/tooltip';

interface NavGroup {
  label: string;
  items: MenuItem[];
}

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    AvatarModule,
    ButtonModule,
    DrawerModule,
    Tooltip,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  private readonly authService: AuthService = inject(AuthService);

  sidebarVisible: WritableSignal<boolean> = signal(false);
  username: Signal<string> = this.authService.username;

  readonly navGroups: NavGroup[] = [
    {
      label: 'Overview',
      items: [
        { label: 'Dashboard', icon: 'pi pi-home', routerLink: '/dashboard' },
        { label: 'Reports', icon: 'pi pi-chart-bar', routerLink: '/reports' },
      ],
    },
    {
      label: 'Money',
      items: [
        { label: 'Transactions', icon: 'pi pi-list', routerLink: '/transactions' },
        { label: 'Accounts', icon: 'pi pi-wallet', routerLink: '/accounts' },
        { label: 'Budgets', icon: 'pi pi-calendar', routerLink: '/budgets' },
        { label: 'Recurring', icon: 'pi pi-refresh', routerLink: '/recurring' },
      ],
    },
    {
      label: 'Setup',
      items: [
        { label: 'Categories', icon: 'pi pi-tags', routerLink: '/categories' },
        { label: 'Merchants', icon: 'pi pi-shop', routerLink: '/merchants' },
        { label: 'Settings', icon: 'pi pi-cog', routerLink: '/settings' },
      ],
    },
  ];

  private readonly router: Router = inject(Router);
  private readonly reviewCount: ReviewCountService = inject(ReviewCountService);

  private readonly path: Signal<string> = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e: NavigationEnd): string => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  readonly pageName: Signal<string> = computed((): string => {
    const path: string = this.path().split(/[?#]/)[0];
    const item: MenuItem | undefined = this.navGroups
      .flatMap((g: NavGroup): MenuItem[] => g.items)
      .find((i: MenuItem): boolean => path === i.routerLink || path.startsWith(`${i.routerLink}/`));
    return item?.label ?? '';
  });

  readonly transactionsBadge: Signal<string> = computed((): string => {
    const count: number = this.reviewCount.uncategorized();
    if (count <= 0) return '';
    return count > 99 ? '99+' : String(count);
  });

  protected readonly drawerPt = {
    root: { 'aria-label': 'Navigation' },
    pcCloseButton: { root: { class: 'size-11' } },
  };

  private readonly openNav = viewChild('openNav', { read: ElementRef });

  private wasOpen = false;

  constructor() {
    this.reviewCount.refresh();

    effect((): void => {
      const open = this.sidebarVisible();
      if (this.wasOpen && !open) {
        this.restoreFocus();
      }
      this.wasOpen = open;
    });
  }

  toggleSidebar(): void {
    this.sidebarVisible.update((v: boolean): boolean => !v);
  }

  focusDrawer(): void {
    document.querySelector<HTMLElement>('[data-testid="drawer-nav"] a')?.focus();
  }

  restoreFocus(): void {
    setTimeout((): void => {
      this.openNav()?.nativeElement.querySelector('button')?.focus();
    }, 0);
  }

  skipToMain(event: Event): void {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  logout(): void {
    this.authService.logout();
  }
}
