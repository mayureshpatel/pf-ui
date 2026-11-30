import {
  computed,
  Directive,
  effect,
  input,
  InputSignal,
  OnInit,
  output,
  OutputEmitterRef,
  signal,
  Signal,
  untracked,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatchType, RuleDraft } from '@models/category-rule.model';
import {
  amountRangeError,
  joinKeywords,
  keywordTooLong,
  MAX_KEYWORDS,
  parseKeywords,
} from '../utils/settings-helpers';
import { RuleFormFieldsComponent } from './rule-form-fields.component';

export const MAX_PRIORITY = 2_147_483_647;

export const MATCH_TYPE_OPTIONS: { label: string; value: MatchType }[] = [
  { label: 'Any keyword', value: 'OR' },
  { label: 'All keywords', value: 'AND' },
];

function keywordsValidator(control: AbstractControl<string>): ValidationErrors | null {
  const keywords: string[] = parseKeywords(control.value ?? '');
  if (keywords.length === 0) return { required: true };
  if (keywords.length > MAX_KEYWORDS) return { maxcount: true };
  return keywordTooLong(keywords) ? { maxlength: true } : null;
}

function hasBadKeywords(control: AbstractControl<string>): boolean {
  return control.invalid && !control.hasError('required');
}

function amountRangeValidator(group: AbstractControl): ValidationErrors | null {
  const min: number | null = group.get('minAmount')?.value ?? null;
  const max: number | null = group.get('maxAmount')?.value ?? null;
  return amountRangeError(min, max) ? { range: true } : null;
}

export interface RuleFormControls {
  keywordsInput: FormControl<string>;
  matchType: FormControl<MatchType>;
  priority: FormControl<number>;
  minAmount: FormControl<number | null>;
  maxAmount: FormControl<number | null>;
}

interface RuleFormValue {
  keywordsInput: string;
  matchType: MatchType;
  priority: number;
  minAmount: number | null;
  maxAmount: number | null;
}

export interface RuleLike {
  id: number;
  keywords: string[];
  matchType: MatchType;
  priority: number;
  minAmount: number | null;
  maxAmount: number | null;
}

export function createRuleForm<T extends Record<string, AbstractControl>>(
  target: T,
): FormGroup<RuleFormControls & T> {
  const common: RuleFormControls = {
    keywordsInput: new FormControl<string>('', {
      nonNullable: true,
      validators: [keywordsValidator],
    }),
    matchType: new FormControl<MatchType>('OR', { nonNullable: true }),
    priority: new FormControl<number>(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(MAX_PRIORITY)],
    }),
    minAmount: new FormControl<number | null>(null, { validators: [Validators.min(0)] }),
    maxAmount: new FormControl<number | null>(null, { validators: [Validators.min(0)] }),
  };
  return new FormGroup<RuleFormControls & T>({ ...common, ...target }, [amountRangeValidator]);
}

@Directive()
export abstract class RuleFormBase<
  TRule extends RuleLike,
  TForm extends FormGroup,
  TDraft extends RuleDraft = RuleDraft,
> implements OnInit {
  readonly rule: InputSignal<TRule | null> = input<TRule | null>(null);
  readonly saving: InputSignal<boolean> = input<boolean>(false);
  readonly initialKeyword: InputSignal<string> = input<string>('');

  readonly remove: OutputEmitterRef<void> = output<void>();
  readonly draftChange: OutputEmitterRef<TDraft | null> = output<TDraft | null>();

  readonly errorMessage: WritableSignal<string | null> = signal<string | null>(null);

  readonly form: TForm = this.buildForm();

  private get shared(): RuleFormControls {
    return this.form.controls as unknown as RuleFormControls;
  }

  readonly isEditMode: Signal<boolean> = computed((): boolean => this.rule() !== null);

  private readonly formKey: Signal<string> = computed((): string =>
    String(this.rule()?.id ?? 'new'),
  );
  private readonly contentKey: Signal<string> = computed((): string => {
    const r: TRule | null = this.rule();
    return r
      ? JSON.stringify([
          r.keywords,
          r.matchType,
          r.priority,
          this.targetKey(r),
          r.minAmount ?? null,
          r.maxAmount ?? null,
        ])
      : '';
  });
  private filledFor: string | null = null;
  private filledContent: string | null = null;

  protected readonly formEvents = toSignal(this.form.events);

  readonly keywordsError: Signal<string | null> = computed((): string | null => {
    this.formEvents();
    const control = this.shared.keywordsInput;
    if (!control.errors) return null;
    if (control.errors['maxcount']) return `Use at most ${MAX_KEYWORDS} keywords.`;
    if (control.errors['maxlength']) return 'Each keyword must be 255 characters or fewer.';
    return control.touched ? 'Enter at least one keyword.' : null;
  });

  readonly keywordsInvalid: Signal<boolean> = computed((): boolean => {
    this.formEvents();
    return hasBadKeywords(this.shared.keywordsInput);
  });

  readonly priorityError: Signal<string | null> = computed((): string | null => {
    this.formEvents();
    const control = this.shared.priority;
    if (!control.invalid || !control.touched) return null;
    return control.errors?.['max']
      ? 'Priority must be 2,147,483,647 or less.'
      : 'Priority must be 0 or more.';
  });

  readonly amountError: Signal<string | null> = computed((): string | null => {
    this.formEvents();
    const { minAmount, maxAmount } = this.shared;
    if ((minAmount.invalid && minAmount.touched) || (maxAmount.invalid && maxAmount.touched)) {
      return 'Amounts must be 0 or more.';
    }
    const touched: boolean = minAmount.touched || maxAmount.touched;
    return touched ? amountRangeError(minAmount.value, maxAmount.value) : null;
  });

  private lastDraft: string | null = null;
  private readonly fields: Signal<RuleFormFieldsComponent | undefined> =
    viewChild(RuleFormFieldsComponent);

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe((): void => this.emitDraft());
    effect((): void => {
      const key: string = this.formKey();
      const content: string = this.contentKey();
      const changedCopy: boolean = content !== this.filledContent;
      if (
        key === this.filledFor &&
        !(changedCopy && untracked((): boolean => this.form.pristine))
      ) {
        return;
      }
      untracked((): void => this.fill(key));
    });
  }

  protected abstract buildForm(): TForm;

  protected abstract targetKey(rule: TRule): unknown;

  protected abstract targetValue(rule: TRule | null): Record<string, unknown>;

  protected draftExtras(): Partial<TDraft> {
    return {};
  }

  ngOnInit(): void {
    const key: string = this.formKey();
    if (key !== this.filledFor) this.fill(key);
  }

  private fill(key: string): void {
    this.filledFor = key;
    this.filledContent = this.contentKey();
    this.errorMessage.set(null);
    const rule: TRule | null = this.rule();
    this.form.reset({
      keywordsInput: rule ? joinKeywords(rule.keywords) : this.initialKeyword(),
      matchType: rule?.matchType ?? 'OR',
      priority: rule?.priority ?? 0,
      minAmount: rule?.minAmount ?? null,
      maxAmount: rule?.maxAmount ?? null,
      ...this.targetValue(rule),
    } as never);
    this.emitDraft();
  }

  private emitDraft(): void {
    const raw: RuleFormValue = this.form.getRawValue();
    const keywords: string[] = parseKeywords(raw.keywordsInput);
    const draft: TDraft | null =
      keywords.length === 0 || hasBadKeywords(this.shared.keywordsInput)
        ? null
        : ({
            ruleId: this.rule()?.id ?? null,
            keywords,
            matchType: raw.matchType,
            priority: raw.priority ?? 0,
            minAmount: raw.minAmount ?? null,
            maxAmount: raw.maxAmount ?? null,
            ...this.draftExtras(),
          } as TDraft);
    const key: string = JSON.stringify(draft);
    if (key === this.lastDraft) return;
    this.lastDraft = key;
    this.draftChange.emit(draft);
  }

  protected commonValue(): {
    keywords: string[];
    matchType: MatchType;
    priority: number;
    minAmount: number | null;
    maxAmount: number | null;
  } {
    const raw: RuleFormValue = this.form.getRawValue();
    return {
      keywords: parseKeywords(raw.keywordsInput),
      matchType: raw.matchType,
      priority: raw.priority,
      minAmount: raw.minAmount,
      maxAmount: raw.maxAmount,
    };
  }

  focusKeywords(): void {
    this.fields()?.focusKeywords();
  }

  protected prepareSubmit(): boolean {
    this.errorMessage.set(null);
    this.form.markAllAsTouched();
    return !this.form.invalid && !this.saving();
  }
}
