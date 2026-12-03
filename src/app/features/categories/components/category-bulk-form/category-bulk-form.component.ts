import { RovingFocusDirective } from '@shared/directives/roving-focus.directive';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  InputSignal,
  output,
  OutputEmitterRef,
  signal,
  Signal,
  WritableSignal,
} from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import {
  CategoryBatchGroup,
  CategoryBatchRequest,
  CategoryBatchResult,
  Category,
  CategoryType,
} from '@models/category.model';
import { CATEGORY_COLORS, getCategoryColor } from '@shared/utils/category.utils';
import {
  BULK_MAX_GROUPS,
  BULK_MAX_NAME_LENGTH,
  BULK_MAX_NAMES,
  categoryCount,
  overLongNames,
  parseNames,
  preview,
} from '../../utils/category-bulk';
import {
  CATEGORY_ICONS,
  CATEGORY_TYPE_OPTIONS,
  COLOR_NAMES,
} from '../category-edit-form/category-edit-form.component';

type GroupForm = FormGroup<{
  parentId: FormControl<number | null>;
  name: FormControl<string>;
  type: FormControl<CategoryType>;
  color: FormControl<string>;
  icon: FormControl<string>;
  subcategories: FormControl<string>;
}>;

interface GroupSummary {
  existingParent: boolean;
  nameMissing: boolean;
  nameTooLong: boolean;
  subcategoryCount: number;
  tooLong: string[];
}

@Component({
  selector: 'app-category-bulk-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    InputTextModule,
    SelectModule,
    TextareaModule,
    RovingFocusDirective,
  ],
  templateUrl: './category-bulk-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryBulkFormComponent {
  readonly result: InputSignal<CategoryBatchResult | null> = input<CategoryBatchResult | null>(
    null,
  );
  readonly parents: InputSignal<Category[]> = input<Category[]>([]);
  readonly saving: InputSignal<boolean> = input<boolean>(false);
  readonly errorMessage: InputSignal<string | null> = input<string | null>(null);

  readonly save: OutputEmitterRef<CategoryBatchRequest> = output<CategoryBatchRequest>();
  readonly done: OutputEmitterRef<void> = output<void>();

  readonly colors: string[] = CATEGORY_COLORS;
  readonly colorNames: string[] = COLOR_NAMES;
  readonly icons: string[] = CATEGORY_ICONS;
  readonly typeOptions = CATEGORY_TYPE_OPTIONS;
  readonly maxGroups: number = BULK_MAX_GROUPS;
  readonly maxNames: number = BULK_MAX_NAMES;
  readonly maxNameLength: number = BULK_MAX_NAME_LENGTH;

  private readonly groups = new FormArray<GroupForm>([this.newGroup()]);
  readonly form = new FormGroup({ groups: this.groups });
  readonly cards: WritableSignal<GroupForm[]> = signal<GroupForm[]>([...this.groups.controls]);

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef<HTMLElement>);
  private readonly injector: Injector = inject(Injector);
  readonly categoryCount = categoryCount;
  private readonly formEvents = toSignal(this.form.events);

  readonly summaries: Signal<GroupSummary[]> = computed((): GroupSummary[] => {
    this.formEvents();
    return this.cards().map((card: GroupForm): GroupSummary => {
      const raw = card.getRawValue();
      const names: string[] = parseNames(raw.subcategories);
      const name: string = raw.name.trim();
      return {
        existingParent: raw.parentId !== null,
        nameMissing: raw.parentId === null && name === '',
        nameTooLong: raw.parentId === null && name.length > BULK_MAX_NAME_LENGTH,
        subcategoryCount: names.length,
        tooLong: overLongNames(names),
      };
    });
  });

  readonly parentCount: Signal<number> = computed(
    (): number => this.summaries().filter((s: GroupSummary): boolean => !s.existingParent).length,
  );
  readonly groupCount: Signal<number> = computed((): number => this.cards().length);
  readonly parentOptions: Signal<{ id: number | null; name: string }[]> = computed(() => [
    { id: null, name: 'A new parent' },
    ...this.parents().map((p: Category) => ({ id: p.id, name: p.name })),
  ]);
  readonly subcategoryTotal: Signal<number> = computed((): number =>
    this.summaries().reduce((sum: number, s: GroupSummary): number => sum + s.subcategoryCount, 0),
  );
  readonly totalNames: Signal<number> = computed(
    (): number => this.parentCount() + this.subcategoryTotal(),
  );

  readonly problems: Signal<string[]> = computed((): string[] => {
    this.formEvents();
    const problems: string[] = [];
    if (this.groupCount() > BULK_MAX_GROUPS) {
      problems.push(
        `You can add at most ${BULK_MAX_GROUPS} parents at once; there are ${this.groupCount()}.`,
      );
    }
    if (this.totalNames() > BULK_MAX_NAMES) {
      problems.push(
        `You can add at most ${BULK_MAX_NAMES} names at once; there are ${this.totalNames()}.`,
      );
    }
    for (const card of this.cards()) {
      const raw = card.getRawValue();
      const ownName: string[] = raw.parentId === null ? [raw.name.trim()] : [];
      for (const name of [...ownName, ...overLongNames(parseNames(raw.subcategories))]) {
        if (name.length > BULK_MAX_NAME_LENGTH) {
          problems.push(`"${preview(name)}" is longer than ${BULK_MAX_NAME_LENGTH} characters.`);
        }
      }
    }
    return problems;
  });

  readonly nearLimit: Signal<string | null> = computed((): string | null => {
    if (this.problems().length > 0) return null;
    if (this.groupCount() >= BULK_MAX_GROUPS * 0.8) {
      return `Close to the limit of ${BULK_MAX_GROUPS} parents at once.`;
    }
    if (this.totalNames() >= BULK_MAX_NAMES * 0.8) {
      return `Close to the limit of ${BULK_MAX_NAMES} names at once.`;
    }
    return null;
  });

  readonly canSubmit: Signal<boolean> = computed(
    (): boolean =>
      this.problems().length === 0 &&
      this.summaries().every((s: GroupSummary): boolean => !s.nameMissing) &&
      this.emptyUnderParentCount() === 0 &&
      !this.saving(),
  );

  readonly emptyUnderParentCount: Signal<number> = computed(
    (): number =>
      this.summaries().filter(
        (s: GroupSummary): boolean => s.existingParent && s.subcategoryCount === 0,
      ).length,
  );

  readonly unnamedCount: Signal<number> = computed(
    (): number => this.summaries().filter((s: GroupSummary): boolean => s.nameMissing).length,
  );

  readonly summaryText: Signal<string> = computed((): string => {
    const parents = `${this.parentCount()} ${this.parentCount() === 1 ? 'parent' : 'parents'}`;
    const subs = `${this.subcategoryTotal()} ${this.subcategoryTotal() === 1 ? 'subcategory' : 'subcategories'}`;
    return `${categoryCount(this.totalNames())} to create: ${parents} and ${subs}`;
  });

  readonly skippedReasonText = (reason: string | undefined): string => reason || 'Skipped';

  constructor() {
    afterNextRender((): void => this.focusFirstField(), { injector: this.injector });
  }

  private newGroup(): GroupForm {
    return new FormGroup({
      parentId: new FormControl<number | null>(null),
      name: new FormControl<string>('', { nonNullable: true }),
      type: new FormControl<CategoryType>(CategoryType.EXPENSE, { nonNullable: true }),
      color: new FormControl<string>(CATEGORY_COLORS[0], { nonNullable: true }),
      icon: new FormControl<string>('', { nonNullable: true }),
      subcategories: new FormControl<string>('', { nonNullable: true }),
    });
  }

  addGroup(): void {
    this.groups.push(this.newGroup());
    this.cards.set([...this.groups.controls]);
    this.form.markAsDirty();
    afterNextRender(
      (): void => {
        const names =
          this.host.nativeElement.querySelectorAll<HTMLElement>('input[id^="bulk-name-"]');
        names[names.length - 1]?.focus();
      },
      { injector: this.injector },
    );
  }

  removeGroup(index: number): void {
    if (index === 0 || index >= this.groups.length) return;
    this.groups.removeAt(index);
    this.cards.set([...this.groups.controls]);
    this.form.markAsDirty();
  }

  selectColor(card: GroupForm, color: string): void {
    card.controls.color.setValue(card.controls.color.value === color ? '' : color);
    card.controls.color.markAsDirty();
  }

  selectIcon(card: GroupForm, icon: string): void {
    card.controls.icon.setValue(card.controls.icon.value === icon ? '' : icon);
    card.controls.icon.markAsDirty();
  }

  iconTabStop(card: GroupForm, index: number): boolean {
    const selected: number = this.icons.indexOf(card.controls.icon.value ?? '');
    return index === (selected === -1 ? 0 : selected);
  }

  colorTabStop(card: GroupForm, index: number): boolean {
    const selected: number = this.colors.indexOf(card.controls.color.value ?? '');
    return index === (selected === -1 ? 0 : selected);
  }

  iconLabel(icon: string): string {
    return icon.replace(/^pi-/, '').replace(/-/g, ' ');
  }

  submit(): void {
    if (!this.canSubmit()) {
      this.form.markAllAsTouched();
      return;
    }
    this.save.emit({
      groups: this.cards().map((card: GroupForm): CategoryBatchGroup => {
        const raw = card.getRawValue();
        const subcategories: string[] = parseNames(raw.subcategories);
        if (raw.parentId !== null) return { parentId: raw.parentId, subcategories };
        const name: string = raw.name.trim();
        return {
          name,
          type: raw.type,
          color: raw.color || getCategoryColor(name),
          icon: raw.icon || undefined,
          subcategories,
        };
      }),
    });
  }

  private focusFirstField(): void {
    this.host.nativeElement.querySelector<HTMLElement>('input[id^="bulk-name-"]')?.focus();
  }
}
