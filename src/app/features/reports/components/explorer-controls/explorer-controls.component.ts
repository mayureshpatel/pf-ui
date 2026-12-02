import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  signal,
  Signal,
  WritableSignal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { toLocalDateString } from '@shared/utils/transaction.utils';
import { Compare, ExploreState, GroupBy, Measure, Side } from '../../models/reports.model';
import {
  applyStartView,
  COMPARE_LABELS,
  GROUP_LABELS,
  isAllowed,
  MEASURE_LABELS,
  RangePreset,
  rangePresets,
  StartView,
  startViews,
} from '../../utils/explore-helpers';
import { COMPARES, GROUP_BYS, MEASURES } from '../../utils/explore-state';

interface GroupByOption {
  value: GroupBy;
  label: string;
  disabled: boolean;
  reason: string | null;
}

const CUSTOM = 'custom';
const MIN_DATE = '2000-01-01';

@Component({
  selector: 'app-explorer-controls',
  standalone: true,
  imports: [FormsModule, InputTextModule, SelectModule],
  templateUrl: './explorer-controls.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerControlsComponent {
  readonly state: InputSignal<ExploreState> = input.required<ExploreState>();
  readonly stateChange: OutputEmitterRef<Partial<ExploreState>> = output<Partial<ExploreState>>();

  protected readonly measures: Measure[] = MEASURES;
  protected readonly sides: Side[] = ['SPENDING', 'INCOME'];
  protected readonly measureLabels: Record<Measure, string> = MEASURE_LABELS;
  protected readonly startViews: StartView[] = startViews;
  protected readonly compareOptions: { value: Compare; label: string }[] = COMPARES.map(
    (value: Compare) => ({ value, label: COMPARE_LABELS[value] }),
  );

  private readonly presets: RangePreset[] = rangePresets();
  protected readonly rangeOptions: { value: string; label: string }[] = [
    ...this.presets.map((p: RangePreset) => ({ value: p.key, label: p.label })),
    { value: CUSTOM, label: 'Custom range' },
  ];

  protected readonly note: WritableSignal<string | null> = signal(null);
  private readonly customOpen: WritableSignal<boolean> = signal(false);
  protected readonly draftStart: WritableSignal<string> = signal('');
  protected readonly draftEnd: WritableSignal<string> = signal('');

  constructor() {
    effect((): void => {
      const state: ExploreState = this.state();
      this.draftStart.set(state.startDate);
      this.draftEnd.set(state.endDate);
    });
  }

  protected readonly rangeKey: Signal<string> = computed((): string => {
    if (this.customOpen()) return CUSTOM;
    const state: ExploreState = this.state();
    const match: RangePreset | undefined = this.presets.find(
      (p: RangePreset) =>
        p.label === state.rangeLabel &&
        p.startDate === state.startDate &&
        p.endDate === state.endDate,
    );
    return match ? match.key : CUSTOM;
  });

  protected readonly groupByOptions: Signal<GroupByOption[]> = computed((): GroupByOption[] => {
    const state: ExploreState = this.state();
    const subcategoryAvailable: boolean =
      state.filters.categoryId !== undefined || state.groupBy === 'SUBCATEGORY';
    return GROUP_BYS.filter((g: GroupBy) => g !== 'SUBCATEGORY' || subcategoryAvailable).map(
      (value: GroupBy): GroupByOption => {
        const allowed = isAllowed(state.measure, value);
        return {
          value,
          label: GROUP_LABELS[value],
          disabled: !allowed.ok,
          reason: allowed.reason ?? null,
        };
      },
    );
  });

  protected readonly groupByHint: Signal<string | null> = computed(
    (): string | null =>
      this.groupByOptions().find((o: GroupByOption) => o.disabled)?.reason ?? null,
  );

  protected onMeasure(measure: Measure): void {
    if (isAllowed(measure, this.state().groupBy).ok) {
      this.note.set(null);
      this.stateChange.emit({ measure });
      return;
    }
    this.note.set(
      `${MEASURE_LABELS[measure]} only makes sense over time, so the grouping switched to Month.`,
    );
    this.stateChange.emit({ measure, groupBy: 'MONTH' });
  }

  protected onSide(side: Side): void {
    this.note.set(null);
    this.stateChange.emit({ side });
  }

  protected onGroupBy(groupBy: GroupBy): void {
    this.note.set(null);
    this.stateChange.emit({ groupBy, leaf: false });
  }

  protected onCompare(compare: Compare): void {
    this.note.set(null);
    this.stateChange.emit({ compare });
  }

  protected onRange(key: string): void {
    this.note.set(null);
    this.dateError.set(null);
    this.startError.set(false);
    this.endError.set(false);
    if (key === CUSTOM) {
      this.draftStart.set(this.state().startDate);
      this.draftEnd.set(this.state().endDate);
      this.customOpen.set(true);
      return;
    }
    const preset: RangePreset | undefined = this.presets.find((p: RangePreset) => p.key === key);
    if (!preset) return;
    this.customOpen.set(false);
    this.stateChange.emit({
      startDate: preset.startDate,
      endDate: preset.endDate,
      rangeLabel: preset.label,
    });
  }

  protected readonly dateError: WritableSignal<string | null> = signal(null);
  protected readonly startError: WritableSignal<boolean> = signal(false);
  protected readonly endError: WritableSignal<boolean> = signal(false);

  protected onDate(which: 'start' | 'end', input: HTMLInputElement): void {
    const value: string = input.value;
    const draft: WritableSignal<string> = which === 'start' ? this.draftStart : this.draftEnd;
    const start: string = which === 'start' ? value : this.draftStart();
    const end: string = which === 'end' ? value : this.draftEnd();
    const problem: string | null = this.problemWith(which, start, end);
    if (problem) {
      this.dateError.set(problem);
      const reversed: boolean = !!start && !!end && start > end;
      this.startError.set(which === 'start' || reversed);
      this.endError.set(which === 'end' || reversed);
      input.value = draft();
      return;
    }
    draft.set(value);
    this.dateError.set(null);
    this.startError.set(false);
    this.endError.set(false);
    if (start && end) {
      this.stateChange.emit({ startDate: start, endDate: end, rangeLabel: 'Custom' });
    }
  }

  private problemWith(which: 'start' | 'end', start: string, end: string): string | null {
    if (which === 'start' && start && start < MIN_DATE) {
      return 'Dates before 2000 are not supported.';
    }
    if (which === 'start' && start && start > toLocalDateString(new Date())) {
      return 'The start date cannot be in the future.';
    }
    return start && end && start > end ? 'The end date must be on or after the start date.' : null;
  }

  protected onStartView(view: StartView): void {
    this.note.set(null);
    this.dateError.set(null);
    this.startError.set(false);
    this.endError.set(false);
    this.customOpen.set(false);
    this.stateChange.emit(applyStartView(this.state(), view));
  }
}
