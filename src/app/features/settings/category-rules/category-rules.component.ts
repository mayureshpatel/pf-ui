import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, Observable } from 'rxjs';
import { SkeletonModule } from 'primeng/skeleton';
import { CategoryApiService } from '@features/categories/services/category-api.service';
import { Category, CategoryGroup } from '@models/category.model';
import {
  CategoryRule,
  CategoryRuleCreateRequest,
  CategoryRuleUpdateRequest,
  RuleChangePreview,
  RuleDraft,
} from '@models/category-rule.model';
import { RulesPageShellComponent } from '../rules-shell/rules-page-shell.component';
import { RuleFormHandle, RulesPageBase } from '../rules-shell/rules-page-base';
import { RuleRowComponent } from '../rules-shell/rule-row.component';
import { getCategoryColor } from '@shared/utils/category.utils';
import { filterRules } from '../utils/settings-helpers';
import { ApplyRulesDialogComponent } from './components/apply-rules-dialog/apply-rules-dialog.component';
import {
  RuleCreateValue,
  RuleEditFormComponent,
} from './components/rule-edit-form/rule-edit-form.component';
import { RuleMatchListComponent } from './components/rule-match-list/rule-match-list.component';
import { CategoryRuleApiService } from './services/category-rule-api.service';

@Component({
  selector: 'app-category-rules',
  standalone: true,
  imports: [
    SkeletonModule,
    RulesPageShellComponent,
    RuleRowComponent,
    RuleEditFormComponent,
    RuleMatchListComponent,
    ApplyRulesDialogComponent,
  ],
  templateUrl: './category-rules.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryRulesComponent extends RulesPageBase<CategoryRule> implements OnInit {
  private readonly api: CategoryRuleApiService = inject(CategoryRuleApiService);
  private readonly categoryApi: CategoryApiService = inject(CategoryApiService);
  protected readonly groups: WritableSignal<CategoryGroup[]> = signal([]);
  protected readonly draft: WritableSignal<RuleDraft | null> = signal(null);
  protected readonly previewItems: WritableSignal<RuleChangePreview[]> = signal([]);

  private readonly shell = viewChild(RulesPageShellComponent);
  protected readonly ruleForm = viewChild<RuleEditFormComponent>('ruleForm');

  protected readonly loadFailureMessage: string = 'Failed to load category rules.';

  protected fetchRules(): Observable<CategoryRule[]> {
    return this.api.getRules();
  }

  protected removeRule(id: number): Observable<unknown> {
    return this.api.deleteRule(id);
  }

  protected filterRules(rules: CategoryRule[], search: string): CategoryRule[] {
    return filterRules(rules, search);
  }

  protected formHandle(): RuleFormHandle | undefined {
    return this.ruleForm();
  }

  protected focusShellPanel(): void {
    this.shell()?.focusPanel();
  }

  protected resetDraft(): void {
    this.draft.set(null);
  }

  ngOnInit(): void {
    this.loadRules();
    this.loadGroups();
  }

  private loadGroups(): void {
    this.categoryApi
      .getGroupedCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups: CategoryGroup[]): void => this.groups.set(groups),
        error: (err: unknown): void => {
          console.error('Failed to load categories:', err);
          this.toast.error('Failed to load categories.');
        },
      });
  }

  readonly color = (category: Category | null): string =>
    category ? category.color || getCategoryColor(category.name) : 'var(--p-surface-400)';

  saveRule(request: RuleCreateValue | CategoryRuleUpdateRequest): void {
    if (this.saving()) return;
    const call: Observable<number | null | undefined> =
      'id' in request
        ? this.api.updateRule(request)
        : this.api.createRule(request as CategoryRuleCreateRequest);
    this.persist(call, 'id' in request ? request.id : null);
  }

  openApplyPreview(): void {
    if (this.applying()) return;
    this.applying.set(true);
    this.api
      .previewApply()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.applying.set(false)),
      )
      .subscribe({
        next: (items: RuleChangePreview[]): void => {
          if (items.length === 0) {
            this.toast.info('No pending transactions match your current rules.');
            return;
          }
          this.previewItems.set(items);
          this.showApplyDialog.set(true);
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Preview failed:', err);
          this.toast.error(err.error?.detail || 'Failed to generate rule preview.');
        },
      });
  }

  confirmApply(): void {
    if (this.applying()) return;
    this.applying.set(true);
    this.api
      .applyRules()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => this.applying.set(false)),
      )
      .subscribe({
        next: (): void => {
          this.showApplyDialog.set(false);
          this.toast.success('Rules successfully applied to transactions.');
          this.loadRules();
        },
        error: (err: HttpErrorResponse): void => {
          console.error('Rule application failed:', err);
          this.toast.error(err.error?.detail || 'Failed to apply rules.');
        },
      });
  }
}
