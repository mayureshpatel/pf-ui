import { ButtonModule } from 'primeng/button';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  Signal,
  signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { AuthService } from '@core/auth/auth.service';
import { PagePanel } from '@core/services/page-panel';
import { PageSave } from '@core/services/page-save';
import { ToastService } from '@core/services/toast.service';
import { TagApiService } from '@features/tags/services/tag-api.service';
import { Tag } from '@models/tag.model';
import { PageErrorStateComponent } from '@shared/components/page-error-state/page-error-state.component';
import { ScreenToolbarComponent } from '@shared/components/screen-toolbar/screen-toolbar';
import { SidePanelComponent } from '@shared/components/side-panel/side-panel.component';
import { SettingsGuard } from '../settings.guard';
import {
  DEFAULT_TAG_COLOR,
  filterTags,
  readableTextColor,
  sortTags,
  tagTransactionsQuery,
} from '../utils/settings-helpers';
import {
  TagCreateValue,
  TagEditFormComponent,
  TagUpdateValue,
} from './components/tag-edit-form/tag-edit-form.component';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';

type TagPanelMode = 'overview' | 'tag' | 'add';

const TAG_GONE = 'That tag no longer exists.';

function goneReason(error: HttpErrorResponse): string | null {
  return error.status === 403 || error.status === 404 ? TAG_GONE : null;
}

@Component({
  selector: 'app-tags',
  standalone: true,
  imports: [
    ButtonModule,
    SkeletonModule,
    ScreenToolbarComponent,
    SidePanelComponent,
    TagEditFormComponent,
    PageErrorStateComponent,
  ],
  templateUrl: './tags.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TagsComponent implements OnInit {
  private readonly api: TagApiService = inject(TagApiService);
  private readonly auth: AuthService = inject(AuthService);
  private readonly router: Router = inject(Router);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirmationService: ConfirmationService = inject(ConfirmationService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly guard: SettingsGuard | null = inject(SettingsGuard, { optional: true });

  protected readonly tags: WritableSignal<Tag[]> = signal([]);
  protected readonly loading: WritableSignal<boolean> = signal(false);
  protected readonly loadError: WritableSignal<boolean> = signal(false);
  protected readonly loadedOnce: WritableSignal<boolean> = signal(false);
  private readonly changes: PageSave = new PageSave();
  protected readonly saving: Signal<boolean> = this.changes.saving;
  protected readonly search: WritableSignal<string> = signal('');
  private readonly pagePanel: PagePanel<TagPanelMode> = new PagePanel<TagPanelMode>({
    closed: 'overview',
    dirty: (mode: TagPanelMode): boolean => mode !== 'overview' && !!this.tagForm()?.form.dirty,
    focus: (): void => this.panel()?.focus(),
  });
  protected readonly panelMode: Signal<TagPanelMode> = this.pagePanel.mode;
  protected readonly selectedTagId: WritableSignal<number | null> = signal(null);

  protected readonly visibleTags: Signal<Tag[]> = computed((): Tag[] =>
    sortTags(filterTags(this.tags(), this.search())),
  );
  protected readonly selectedTag: Signal<Tag | null> = computed(
    (): Tag | null => this.tags().find((t: Tag): boolean => t.id === this.selectedTagId()) ?? null,
  );
  protected readonly onlyAddMode: Signal<boolean> = computed(
    (): boolean =>
      this.loadedOnce() &&
      this.tags().length === 0 &&
      !this.loading() &&
      !this.loadError() &&
      this.panelMode() === 'add',
  );
  protected readonly panelTitle: Signal<string> = computed((): string => {
    switch (this.panelMode()) {
      case 'add':
        return 'Add tag';
      case 'tag':
        return this.selectedTag()?.name ?? 'Tag';
      default:
        return 'Overview';
    }
  });

  private readonly panel = viewChild(SidePanelComponent);
  protected readonly tagForm = viewChild<TagEditFormComponent>('tagForm');
  private loadSubscription: Subscription | null = null;
  private loadRun = 0;

  private readonly isDirty = (): boolean => this.pagePanel.dirty();

  constructor() {
    this.guard?.register(this.isDirty, this.saving);
    this.destroyRef.onDestroy((): void => this.guard?.unregister(this.isDirty));
  }

  ngOnInit(): void {
    this.loadTags();
  }

  readonly color = (tag: Tag): string => tag.color || DEFAULT_TAG_COLOR;
  readonly textColor = (tag: Tag): string => readableTextColor(this.color(tag));

  loadTags(afterLoad?: () => void): void {
    this.loadSubscription?.unsubscribe();
    const run: number = ++this.loadRun;
    this.loading.set(true);
    this.loadError.set(false);
    this.loadSubscription = this.api
      .getTags(SKIP_TOAST_OPTIONS)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize((): void => {
          if (run === this.loadRun) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (data: Tag[]): void => {
          this.tags.set(data);
          this.loadedOnce.set(true);
          this.afterTagsLoaded(data);
          afterLoad?.();
        },
        error: (err: unknown): void => {
          console.error('Failed to load tags:', err);
          if (this.panelMode() !== 'overview') this.toast.error('Failed to load tags.');
          this.loadError.set(true);
        },
      });
  }

  private afterTagsLoaded(data: Tag[]): void {
    if (data.length === 0) {
      if (this.panelMode() === 'tag') this.toast.info(TAG_GONE);
      this.selectedTagId.set(null);
      this.pagePanel.go('add', false);
      return;
    }
    if (this.panelMode() === 'tag' && !data.some((t: Tag) => t.id === this.selectedTagId())) {
      this.toast.info(TAG_GONE);
      this.closePanel();
    }
  }

  openTag(tag: Tag): void {
    if (this.panelMode() === 'tag' && this.selectedTagId() === tag.id) return;
    this.pagePanel.confirmDiscard((): void => {
      this.selectedTagId.set(tag.id);
      this.pagePanel.go('tag');
    });
  }

  startAdd(): void {
    if (this.panelMode() === 'add') return;
    this.pagePanel.confirmDiscard((): void => {
      this.selectedTagId.set(null);
      this.pagePanel.go('add');
    });
  }

  back(): void {
    if (this.panelMode() === 'overview') return;
    this.pagePanel.confirmDiscard((): void => this.closePanel());
  }

  closePanel(): void {
    this.selectedTagId.set(null);
    this.pagePanel.go('overview');
  }

  onPanelClose(): void {
    if (this.panelMode() === 'overview' || this.onlyAddMode()) return;
    this.back();
  }

  onPanelSave(): void {
    this.tagForm()?.submit();
  }

  clearSearch(): void {
    this.search.set('');
  }

  viewTransactions(): void {
    const tag: Tag | null = this.selectedTag();
    if (tag) {
      void this.router.navigate(['/transactions'], { queryParams: tagTransactionsQuery(tag) });
    }
  }

  saveTag(request: TagCreateValue | TagUpdateValue): void {
    const existingId: number | null = 'id' in request ? request.id : null;
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run<number | null | undefined>(
      () =>
        'id' in request
          ? this.api.updateTag(request)
          : this.api.createTag({ userId: this.auth.user()?.id ?? 0, ...request }),
      {
        success: existingId === null ? 'Tag added' : 'Tag saved',
        fallback: 'Failed to save the tag.',
        reason: goneReason,
        onDone: (created: number | null | undefined): void => {
          if (stillHere()) {
            this.tagForm()?.form.markAsPristine();
            this.selectedTagId.set(existingId ?? (created as number));
            this.pagePanel.go('tag');
          }
          this.loadTags();
        },
        onFail: (error: HttpErrorResponse, message: string): boolean => {
          if (!stillHere()) return this.reloadElsewhere(error);
          if (!this.reloadIfGone(error)) this.tagForm()?.errorMessage.set(message);
          return true;
        },
      },
    );
  }

  deleteSelected(): void {
    const tag: Tag | null = this.selectedTag();
    if (!tag) return;
    this.confirmationService.confirm({
      header: 'Delete tag?',
      message: `Delete the ${tag.name} tag? It is also removed from any transactions that carry it.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: (): void => this.performDelete(tag),
    });
  }

  private performDelete(tag: Tag): void {
    const stillHere: () => boolean = this.pagePanel.watchSession();
    this.changes.run(() => this.api.deleteTag(tag.id), {
      success: 'Tag deleted',
      fallback: 'Failed to delete tag.',
      reason: goneReason,
      onDone: (): void => {
        if (stillHere()) {
          this.tagForm()?.form.markAsPristine();
          this.pagePanel.forgetOpener();
          this.closePanel();
        }
        this.loadTags();
      },
      onFail: (error: HttpErrorResponse): boolean =>
        stillHere() ? this.reloadIfGone(error) : this.reloadElsewhere(error),
    });
  }

  private reloadElsewhere(error: HttpErrorResponse): false {
    if (goneReason(error) !== null) this.loadTags();
    return false;
  }

  private reloadIfGone(error: HttpErrorResponse): boolean {
    if (goneReason(error) === null) return false;
    this.tagForm()?.form.markAsPristine();
    this.loadTags();
    return true;
  }
}
