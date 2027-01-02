import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  InputSignal,
  ElementRef,
  OnInit,
  output,
  OutputEmitterRef,
  signal,
  Signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Params, Router } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import { SkeletonModule } from 'primeng/skeleton';
import { Account, AccountType } from '@models/account.model';
import { AccountApiService } from '@features/accounts/services/account-api.service';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { NetWorthBreakdown, NetWorthGroup } from '../../models/reports.model';
import { ReportApiService } from '../../services/report-api.service';
import { accountsQuery } from '../../utils/net-worth-helpers';
import {
  defaultNetWorthState,
  fromNetWorthParams,
  NetWorthState,
  toNetWorthParams,
} from '../../utils/net-worth-state';
import { NetWorthCardsComponent } from '../net-worth-cards/net-worth-cards.component';
import { NetWorthChartComponent } from '../net-worth-chart/net-worth-chart.component';
import { NetWorthControlsComponent } from '../net-worth-controls/net-worth-controls.component';
import { NetWorthMovedComponent } from '../net-worth-moved/net-worth-moved.component';
import { NetWorthStoryComponent } from '../net-worth-story/net-worth-story.component';
import { NetWorthTableComponent } from '../net-worth-table/net-worth-table.component';
import { LoadedView } from '@shared/utils/loaded-view';
import { ToastService } from '@core/services/toast.service';

export interface NetWorthParamsChange {
  params: Params;
  push: boolean;
}

const MONTH_NAMES: string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const LIQUID_TYPES: string[] = ['CHECKING', 'SAVINGS', 'CASH'];

const nwOnly = (params: Params): Params =>
  Object.fromEntries(Object.entries(params).filter(([key]) => key.startsWith('nw')));

@Component({
  selector: 'app-net-worth-view',
  standalone: true,
  imports: [
    SkeletonModule,
    PageErrorStateComponent,
    NetWorthControlsComponent,
    NetWorthCardsComponent,
    NetWorthMovedComponent,
    NetWorthChartComponent,
    NetWorthTableComponent,
    NetWorthStoryComponent,
  ],
  templateUrl: './net-worth-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetWorthViewComponent implements OnInit {
  private readonly reportApi: ReportApiService = inject(ReportApiService);
  private readonly accountApi: AccountApiService = inject(AccountApiService);
  private readonly router: Router = inject(Router);
  private readonly toast: ToastService = inject(ToastService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  readonly params: InputSignal<Params> = input.required<Params>();
  readonly accounts: InputSignal<Account[]> = input.required<Account[]>();
  readonly paramsChange: OutputEmitterRef<NetWorthParamsChange> = output<NetWorthParamsChange>();

  protected readonly state: WritableSignal<NetWorthState> = signal(defaultNetWorthState());
  protected readonly types: WritableSignal<AccountType[]> = signal([]);
  protected readonly breakdown: WritableSignal<NetWorthBreakdown | null> = signal(null);
  protected readonly loading: WritableSignal<boolean> = signal(false);
  protected readonly loadError: WritableSignal<boolean> = signal(false);
  protected readonly loadedOnce: WritableSignal<boolean> = signal(false);
  protected readonly note: WritableSignal<string | null> = signal(null);
  protected readonly announcement: WritableSignal<string> = signal('');
  private readonly heading: Signal<ElementRef<HTMLElement> | undefined> =
    viewChild<ElementRef<HTMLElement>>('viewHeading');
  private focusAfterLoad = false;
  private announceTick = false;

  private loadSubscription: Subscription | null = null;
  private loadRun = 0;

  protected readonly groupBy: Signal<'TYPE' | 'ACCOUNT'> = computed((): 'TYPE' | 'ACCOUNT' =>
    this.state().typeCode !== null || this.state().accountId !== null ? 'ACCOUNT' : 'TYPE',
  );
  protected readonly compareLabel: Signal<string | null> = computed(
    (): string | null => this.breakdown()?.comparison?.label ?? null,
  );
  protected readonly filtered: Signal<boolean> = computed(
    (): boolean => this.state().accountIds.length > 0 || this.state().typeCode !== null,
  );
  protected readonly selectedAccount: Signal<NetWorthGroup | null> = computed(
    (): NetWorthGroup | null =>
      this.state().accountId === null
        ? null
        : (this.breakdown()?.groups.find(
            (g: NetWorthGroup) => g.key === String(this.state().accountId),
          ) ?? null),
  );
  protected readonly typeLabel: Signal<string | null> = computed((): string | null => {
    const code: string | null = this.state().typeCode;
    if (code === null) return null;
    return this.types().find((t: AccountType) => t.code === code)?.label ?? code;
  });

  protected readonly hasLiquid: Signal<boolean> = computed((): boolean =>
    (this.breakdown()?.groups ?? []).some((g: NetWorthGroup) => LIQUID_TYPES.includes(g.typeCode)),
  );

  protected readonly asOfLabel: Signal<string | null> = computed((): string | null => {
    const month: string | null = this.state().month;
    if (month === null) return null;
    return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
  });

  protected readonly noAccounts: Signal<boolean> = computed(
    (): boolean => this.accounts().length === 0,
  );

  constructor() {
    effect((): void => {
      const incoming: Params = nwOnly(this.params());
      untracked((): void => this.followUrl(incoming));
    });
    effect((): void => {
      this.accounts();
      untracked((): void => {
        this.recheck();
      });
    });
  }

  ngOnInit(): void {
    const { state, note } = this.checked(fromNetWorthParams(nwOnly(this.params())));
    this.state.set(state);
    this.note.set(note);
    if (note) this.paramsChange.emit({ params: toNetWorthParams(state), push: false });
    let started = false;
    const begin = (): void => {
      if (started) return;
      started = true;
      this.load();
    };
    this.accountApi
      .getAccountTypes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (types: AccountType[]): void => {
          this.types.set(types);
          if (this.recheck()) started = true;
          else begin();
        },
        error: (error: unknown): void => {
          console.error('Failed to load account types:', error);
          begin();
        },
      });
    if (state.typeCode === null) begin();
  }

  private readonly loadedView = new LoadedView(this.toast);

  protected onState(change: Partial<NetWorthState>): void {
    const previous: NetWorthState = this.state();
    let next: NetWorthState = { ...previous, ...change };
    if (
      next.accountId !== null &&
      next.accountIds.length > 0 &&
      !next.accountIds.includes(next.accountId)
    ) {
      next = { ...next, accountId: null };
    }
    const drilled: boolean =
      next.typeCode !== previous.typeCode || next.accountId !== previous.accountId;
    if (drilled) this.focusAfterLoad = true;
    this.note.set(null);
    this.state.set(next);
    this.paramsChange.emit({ params: toNetWorthParams(next), push: drilled });
    this.load();
  }

  protected onMonth(month: string): void {
    this.onState({ month });
  }

  protected onOpenGroup(group: NetWorthGroup): void {
    if (this.groupBy() === 'TYPE') {
      this.onState({ typeCode: group.typeCode, accountId: null });
    } else {
      this.onState({ accountId: Number(group.key) });
    }
  }

  protected stepBack(): void {
    if (this.state().accountId !== null) {
      this.onState({ accountId: null });
    } else if (this.state().typeCode !== null) {
      this.onState({ typeCode: null });
    }
  }

  protected clearFilters(): void {
    this.onState({ accountIds: [], typeCode: null, accountId: null });
  }

  protected onExplorer(query: Params): void {
    void this.router.navigate(['/reports'], { queryParams: query });
  }

  protected onAccounts(accountId: number): void {
    void this.router.navigate(['/accounts'], { queryParams: accountsQuery(accountId) });
  }

  protected addAccount(): void {
    void this.router.navigate(['/accounts']);
  }

  protected load(): void {
    this.loadSubscription?.unsubscribe();
    const run: number = ++this.loadRun;
    this.loading.set(true);
    this.loadError.set(false);
    const view: string = JSON.stringify(this.state());
    this.loadSubscription = this.reportApi
      .getNetWorthBreakdown(this.state())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (breakdown: NetWorthBreakdown): void => {
          const first = !this.loadedOnce();
          this.breakdown.set(breakdown);
          this.loadedOnce.set(true);
          this.loadedView.loaded(view);
          this.announce(first);
          if (this.focusAfterLoad) {
            this.focusAfterLoad = false;
            setTimeout((): void => this.heading()?.nativeElement.focus());
          }
        },
        error: (error: unknown): void => {
          console.error('Failed to load the net worth breakdown:', error);
          if (this.loadedView.keepAfterFailure(view, (): void => this.load())) return;
          this.breakdown.set(null);
          this.loadError.set(true);
        },
      });
  }

  private checked(parsed: { state: NetWorthState; note: string | null }): {
    state: NetWorthState;
    note: string | null;
  } {
    let state: NetWorthState = parsed.state;
    const problems: string[] = [];
    if (state.typeCode !== null && this.types().length > 0 && !this.knownType(state.typeCode)) {
      problems.push(
        `"${state.typeCode}" isn't a known account type, so all account types are shown`,
      );
      state = { ...state, typeCode: null };
    }
    if (
      state.accountId !== null &&
      this.accounts().length > 0 &&
      !this.accounts().some((a: Account) => a.id === state.accountId)
    ) {
      problems.push(`account ${state.accountId} isn't one of your accounts, so it was ignored`);
      state = { ...state, accountId: null };
    }
    const extra: string | null = problems.length
      ? problems.map((p: string) => `${p.charAt(0).toUpperCase()}${p.slice(1)}.`).join(' ')
      : null;
    return { state, note: [parsed.note, extra].filter((n) => n !== null).join(' ') || null };
  }

  private knownType(code: string): boolean {
    return this.types().some((t: AccountType) => t.code === code);
  }

  private recheck(): boolean {
    const current: NetWorthState = this.state();
    const { state, note } = this.checked({ state: current, note: this.note() });
    if (state.typeCode === current.typeCode && state.accountId === current.accountId) return false;
    this.state.set(state);
    this.note.set(note);
    this.paramsChange.emit({ params: toNetWorthParams(state), push: false });
    this.load();
    return true;
  }

  private announce(first: boolean): void {
    const where: string = this.selectedAccount()?.label ?? this.typeLabel() ?? 'all account types';
    this.announceTick = !this.announceTick;
    const lead: string = first ? 'Net worth loaded' : 'Net worth updated';
    this.announcement.set(`${lead}. Showing ${where}.${this.announceTick ? ' ' : ''}`);
  }

  private followUrl(incoming: Params): void {
    const { state, note } = this.checked(fromNetWorthParams(incoming));
    if (JSON.stringify(toNetWorthParams(state)) === JSON.stringify(toNetWorthParams(this.state())))
      return;
    this.state.set(state);
    this.note.set(note);
    this.load();
  }
}
