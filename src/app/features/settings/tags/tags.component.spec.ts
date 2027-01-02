import { vi, Mock, Mocked } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { AuthService } from '@core/auth/auth.service';
import { ToastService } from '@core/services/toast.service';
import { TagApiService } from '@features/tags/services/tag-api.service';
import { Tag } from '@models/tag.model';
import { SettingsGuard } from '../settings.guard';
import { TagsComponent } from './tags.component';
import { SKIP_TOAST_OPTIONS } from '@core/auth/error-toast';

const tag = (id: number, name: string, color: string | null = '#10B981'): Tag => ({
  id,
  userId: 1,
  name,
  color,
});
const trip = tag(1, 'Trip');
const apple = tag(2, 'apple', null);
const work = tag(3, 'Work', '#3B82F6');

describe('TagsComponent', () => {
  let fixture: ComponentFixture<TagsComponent>;
  let component: TagsComponent;
  let api: Mocked<Pick<TagApiService, 'getTags' | 'createTag' | 'updateTag' | 'deleteTag'>>;
  let toast: Mocked<Pick<ToastService, 'success' | 'error' | 'info'>>;
  let confirmation: { confirm: Mock<(c: Confirmation) => void> };
  let router: Mocked<Pick<Router, 'navigate'>>;
  let guard: SettingsGuard;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(TagsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await settle();
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (): string => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const rows = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-tag-row]'));
  const rowNames = (): string[] =>
    rows().map((r) => r.querySelector('[data-tag-name]')!.textContent!.trim());
  const button = (label: string): HTMLButtonElement | undefined =>
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
    );
  const title = (): string => fixture.nativeElement.querySelector('aside h3').textContent.trim();
  const selected = (): string | undefined =>
    rows()
      .find((r) => r.getAttribute('aria-current') === 'true')
      ?.querySelector('[data-tag-name]')
      ?.textContent?.trim();
  const isBusy = (): boolean => fixture.nativeElement.querySelector('[aria-busy="true"]') !== null;
  const type = (selector: string, value: string): void => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector(selector);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const makeDirty = (): void => type('#tag-name', 'Changed');
  const save = (): void => (button('Save changes') ?? button('Save tag'))!.click();
  const pressEscape = (): void => {
    fixture.nativeElement
      .querySelector('app-side-panel aside')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  };

  beforeEach(async () => {
    api = {
      getTags: vi.fn().mockReturnValue(of([trip, apple, work])),
      createTag: vi.fn().mockReturnValue(of(9)),
      updateTag: vi.fn().mockReturnValue(of(1)),
      deleteTag: vi.fn().mockReturnValue(of(undefined)),
    };
    toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
    confirmation = { confirm: vi.fn() };
    router = { navigate: vi.fn().mockResolvedValue(true) };
    await TestBed.configureTestingModule({
      imports: [TagsComponent, NoopAnimationsModule],
      providers: [
        SettingsGuard,
        { provide: TagApiService, useValue: api },
        { provide: AuthService, useValue: { user: () => ({ id: 42 }) } },
        { provide: ToastService, useValue: toast },
        {
          provide: ConfirmationService,
          useValue: { ...confirmation, requireConfirmation$: NEVER },
        },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
    guard = TestBed.inject(SettingsGuard);
  });

  it('should show tags sorted by name ignoring case, as pills', async () => {
    await create();

    expect(rowNames()).toEqual(['apple', 'Trip', 'Work']);
    expect(text()).toContain('3 tags');
  });

  it('should open a tag in the panel and return to overview on Back and Close', async () => {
    await create();

    rows()[1].click();
    await settle();
    const opened = title();
    button('Close')!.click();
    await settle();
    const afterClose = title();
    rows()[0].click();
    await settle();
    pressEscape();
    await settle();

    expect(opened).toBe('Trip');
    expect(afterClose).toBe('Overview');
    expect(title()).toBe('Overview');
  });

  it('should filter by name and say when nothing matches', async () => {
    await create();
    const search = (value: string): void => {
      const input: HTMLInputElement = fixture.nativeElement.querySelector('#tags-search');
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    search('tr');
    const matched = rowNames();
    search('zzz');
    const none = text();
    button('Clear search')!.click();
    fixture.detectChanges();

    expect(matched).toEqual(['Trip']);
    expect(none).toContain('No tags match');
    expect(rows()).toHaveLength(3);
  });

  it('should save an edited tag with its id and keep it open', async () => {
    await create();
    rows()[1].click();
    await settle();
    makeDirty();

    save();
    await settle();

    expect(api.updateTag).toHaveBeenCalledWith({ id: 1, name: 'Changed', color: '#10B981' });
    expect(toast.success).toHaveBeenCalledWith('Tag saved');
    expect(title()).toBe('Trip');
    expect(selected()).toBe('Trip');
    expect(guard.dirty()).toBe(false);
  });

  it('should keep the tag open after saving when the server answers an update with no id', async () => {
    await create();
    rows()[1].click();
    await settle();
    api.updateTag.mockReturnValue(of(undefined as unknown as number));
    makeDirty();

    save();
    await settle();
    component.loadTags();
    await settle();

    expect(selected()).toBe('Trip');
    expect(title()).toBe('Trip');
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('should not trap a phone user in a full-screen sheet when there are no tags', async () => {
    api.getTags.mockReturnValue(of([]));

    await create();
    const empty = fixture.nativeElement.querySelector('aside').className;
    api.getTags.mockReturnValue(of([trip, work]));
    component.loadTags();
    await settle();
    rows()[0].click();
    await settle();
    const open = fixture.nativeElement.querySelector('aside').className;

    expect(empty).not.toContain('fixed');
    expect(open).toContain('fixed');
  });

  it('should select the saved tag at once so a click during the reload is not overwritten', async () => {
    await create();
    rows()[1].click();
    await settle();
    makeDirty();
    const reload = new Subject<Tag[]>();
    api.getTags.mockReturnValue(reload);

    save();
    await settle();
    const duringReload = selected();
    rows()[0].click();
    await settle();
    reload.next([trip, apple, work]);
    reload.complete();
    await settle();

    expect(duringReload).toBe('Trip');
    expect(selected()).toBe('apple');
  });

  it('should say the tag no longer exists when saving one deleted elsewhere', async () => {
    await create();
    rows()[1].click();
    await settle();
    api.updateTag.mockReturnValue(
      throwError(() => ({ status: 403, error: { detail: 'Access Denied' } })),
    );
    api.getTags.mockReturnValue(of([apple, work]));
    makeDirty();

    save();
    await settle();

    expect(text()).not.toContain('Access Denied');
    expect(toast.info).toHaveBeenCalledWith('That tag no longer exists.');
    expect(rows()).toHaveLength(2);
  });

  it('should dock the panel from lg like Accounts and Merchants, not xl', async () => {
    await create();

    const grid: HTMLElement = fixture.nativeElement.querySelector('app-side-panel').parentElement;
    expect(grid.className).toContain('list-panel-grid');
    expect(grid.className).not.toContain('xl:');
  });

  it('should add a tag for the user, open it and say so', async () => {
    await create();
    api.getTags.mockReturnValue(of([trip, apple, work, tag(9, 'Holiday')]));
    button('Add tag')!.click();
    await settle();
    type('#tag-name', 'Holiday');
    type('#tag-color', 'aabbcc');

    save();
    await settle();

    expect(api.createTag).toHaveBeenCalledWith({ userId: 42, name: 'Holiday', color: '#aabbcc' });
    expect(toast.success).toHaveBeenCalledWith('Tag added');
    expect(title()).toBe('Holiday');
    expect(selected()).toBe('Holiday');
  });

  it('should show the server message and stay when saving fails', async () => {
    await create();
    rows()[1].click();
    await settle();
    api.updateTag.mockReturnValue(
      throwError(() => ({ error: { detail: 'A tag with this name already exists.' } })),
    );
    makeDirty();

    save();
    await settle();

    expect(text()).toContain('A tag with this name already exists.');
    expect(button('Saving...')).toBeUndefined();
    expect(button('Save changes')).toBeDefined();
  });

  it('should ask before discarding a dirty form on every route', async () => {
    await create();
    const routes: [string, () => void][] = [
      ['another row', () => rows()[2].click()],
      ['add', () => button('Add tag')!.click()],
      ['close', () => button('Close')!.click()],
      ['Escape', pressEscape],
    ];

    for (const [name, go] of routes) {
      rows()[1].click();
      await settle();
      makeDirty();
      confirmation.confirm.mockClear();
      go();

      expect(confirmation.confirm, name).toHaveBeenCalledTimes(1);
      expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
      confirmation.confirm.mock.calls[0][0].accept!();
      await settle();
      button('Close')?.click();
      await settle();
    }
  });

  it('should ask before Back discards a new tag', async () => {
    await create();
    button('Add tag')!.click();
    await settle();
    makeDirty();

    button('Back')!.click();
    await settle();
    const asked = confirmation.confirm.mock.calls[0][0];
    const stillOpen = title();
    asked.accept!();
    await settle();

    expect(asked.header).toBe('Discard changes?');
    expect(stillOpen).toBe('Add tag');
    expect(title()).toBe('Overview');
  });

  it('should tell the settings host when the form is dirty', async () => {
    await create();
    rows()[1].click();
    await settle();

    const clean = guard.dirty();
    makeDirty();

    expect(clean).toBe(false);
    expect(guard.dirty()).toBe(true);
  });

  it('should ask before deleting and remove the tag', async () => {
    await create();
    rows()[1].click();
    await settle();
    api.getTags.mockReturnValue(of([apple, work]));

    button('Delete tag')!.click();
    const asked = confirmation.confirm.mock.calls[0][0];
    asked.accept!();
    await settle();

    expect(asked.message).toContain('Trip');
    expect(api.deleteTag).toHaveBeenCalledWith(1);
    expect(toast.success).toHaveBeenCalledWith('Tag deleted');
    expect(title()).toBe('Overview');
    expect(rows()).toHaveLength(2);
  });

  it("should show the server's message and keep the tag when delete is refused", async () => {
    await create();
    rows()[1].click();
    await settle();
    api.deleteTag.mockReturnValue(throwError(() => ({ error: { detail: 'Tag is in use.' } })));

    button('Delete tag')!.click();
    confirmation.confirm.mock.calls[0][0].accept!();
    await settle();

    expect(toast.error).toHaveBeenCalledWith('Tag is in use.');
    expect(title()).toBe('Trip');
    expect(rows()).toHaveLength(3);
  });

  it('should open the tag transactions with its id for all time', async () => {
    await create();
    rows()[1].click();
    await settle();

    button('View transactions')!.click();

    expect(router.navigate).toHaveBeenCalledWith(['/transactions'], {
      queryParams: { tagId: '1', period: 'all' },
    });
  });

  it('should tell the settings host that edits being saved are not lost by leaving', async () => {
    await create();
    api.updateTag.mockReturnValue(new Subject<number>());
    rows()[1].click();
    await settle();
    makeDirty();
    const before = guard.losesEdits();

    save();

    expect(before).toBe(true);
    expect(guard.losesEdits()).toBe(false);
    expect(guard.dirty()).toBe(true);
  });

  it('should block a second save while one is in flight', async () => {
    await create();
    const pending = new Subject<number>();
    api.updateTag.mockReturnValue(pending);
    rows()[1].click();
    await settle();
    makeDirty();

    save();
    save();
    await settle();
    button('Saving...')!.click();
    fixture.nativeElement
      .querySelector('aside form')
      .dispatchEvent(new Event('submit', { cancelable: true }));

    expect(api.updateTag).toHaveBeenCalledTimes(1);
    expect(button('Saving...')).toBeDefined();
  });

  it('should block a second delete while one is in flight', async () => {
    await create();
    api.deleteTag.mockReturnValue(new Subject<void>());
    rows()[0].click();
    await settle();

    button('Delete tag')!.click();
    const asked = confirmation.confirm.mock.calls[0][0];
    asked.accept!();
    asked.accept!();

    expect(api.deleteTag).toHaveBeenCalledTimes(1);
  });

  it('should finish a save after the page closes and say how it went', async () => {
    await create();
    const saved = new Subject<number>();
    api.updateTag.mockReturnValue(saved);
    rows()[1].click();
    await settle();
    makeDirty();
    save();
    api.getTags.mockClear();

    fixture.destroy();
    saved.next(1);
    saved.complete();

    expect(toast.success).toHaveBeenCalledWith('Tag saved');
    expect(api.getTags).not.toHaveBeenCalled();
  });

  it("should show the server's reason when a delete fails after the page closes", async () => {
    await create();
    const removed = new Subject<void>();
    api.deleteTag.mockReturnValue(removed);
    rows()[1].click();
    await settle();
    button('Delete tag')!.click();
    confirmation.confirm.mock.calls[0][0].accept!();

    fixture.destroy();
    removed.error({ status: 400, error: { detail: 'Tag is in use.' } });

    expect(toast.error).toHaveBeenCalledWith('Tag is in use.');
  });

  it('should say the tag is gone when that is why a save failed after the page closes', async () => {
    await create();
    const saved = new Subject<number>();
    api.updateTag.mockReturnValue(saved);
    rows()[1].click();
    await settle();
    makeDirty();
    save();

    fixture.destroy();
    saved.error({ status: 403, error: { detail: 'Access Denied' } });

    expect(toast.error).toHaveBeenCalledWith('That tag no longer exists.');
  });

  it('should show a skeleton on the first load and dim on a reload', async () => {
    const first = new Subject<Tag[]>();
    api.getTags.mockReturnValue(first);
    fixture = TestBed.createComponent(TagsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const skeleton = fixture.nativeElement.querySelector('p-skeleton');
    first.next([trip, work]);
    first.complete();
    await settle();
    api.getTags.mockReturnValue(new Subject<Tag[]>());
    component.loadTags();
    await settle();

    expect(skeleton).not.toBeNull();
    expect(fixture.nativeElement.querySelector('p-skeleton')).toBeNull();
    expect(isBusy()).toBe(true);
    expect(rows()).toHaveLength(2);
  });

  it('should keep the rows, with a retry line, when a reload fails', async () => {
    await create();
    api.getTags.mockReturnValue(throwError(() => new Error('boom')));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    component.loadTags();
    await settle();

    expect(fixture.debugElement.query(By.css('app-page-error-state'))).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="reload-failed"]')).not.toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(3);

    api.getTags.mockClear();
    fixture.nativeElement.querySelector('[data-testid="reload-failed"] button').click();

    expect(api.getTags).toHaveBeenCalledTimes(1);
  });

  it('should drop a slower response from an earlier load', async () => {
    await create();
    const slow = new Subject<Tag[]>();
    const fast = new Subject<Tag[]>();
    api.getTags.mockReturnValueOnce(slow).mockReturnValueOnce(fast);

    component.loadTags();
    component.loadTags();
    fast.next([trip]);
    fast.complete();
    slow.next([trip, work]);
    slow.complete();
    await settle();

    expect(rows()).toHaveLength(1);
    expect(isBusy()).toBe(false);
  });

  it('should open Add with no Back when there are no tags', async () => {
    api.getTags.mockReturnValue(of([]));

    await create();

    expect(title()).toBe('Add tag');
    expect(text()).toContain('No tags yet');
    expect(button('Back')).toBeUndefined();
    expect(button('Close')).toBeUndefined();
  });

  it('should return to overview with a toast when the shown tag vanished', async () => {
    await create();
    rows()[1].click();
    await settle();
    api.getTags.mockReturnValue(of([apple, work]));

    component.loadTags();
    await settle();

    expect(title()).toBe('Overview');
    expect(toast.info).toHaveBeenCalledWith('That tag no longer exists.');
  });

  it('should move focus into the panel and back to the opener', async () => {
    await create();
    document.body.appendChild(fixture.nativeElement);
    const opener = rows()[0];
    opener.focus();

    opener.click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve));
    const inPanel = document.activeElement?.tagName;
    button('Close')!.click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve));

    expect(inPanel).toBe('ASIDE');
    expect(document.activeElement).toBe(rows()[0]);
    fixture.nativeElement.remove();
  });

  describe('after the review', () => {
    const openFirst = async (): Promise<void> => {
      rows()[0].focus();
      rows()[0].click();
      await settle();
    };

    it('should ask for the tag list without the generic error toast', async () => {
      await create();

      expect(api.getTags).toHaveBeenCalledWith(SKIP_TOAST_OPTIONS);
    });

    it('should keep the open form, with a retry line, when a reload fails', async () => {
      await create();
      await openFirst();
      api.getTags.mockReturnValue(throwError(() => new Error('down')));

      component.loadTags();
      await settle();

      expect(fixture.nativeElement.querySelector('app-tag-edit-form')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-page-error-state')).toBeNull();
      expect(rows()).toHaveLength(3);
      expect(fixture.nativeElement.querySelector('[data-testid="reload-failed"]')).toBeTruthy();
    });

    it('should say the tag is gone, then switch to Add, when a reload comes back empty', async () => {
      await create();
      await openFirst();
      api.getTags.mockReturnValue(of([]));

      component.loadTags();
      await settle();

      expect(toast.info).toHaveBeenCalledWith('That tag no longer exists.');
      expect(title()).toBe('Add tag');
    });

    it('should put focus on the panel after a delete, not on the row that is about to vanish', async () => {
      await create();
      await openFirst();
      const reload = new Subject<Tag[]>();
      api.getTags.mockReturnValue(reload);
      button('Delete tag')!.click();
      confirmation.confirm.mock.calls[0][0].accept!();

      await settle();
      reload.next([trip, work]);
      reload.complete();
      await settle();

      const panel = fixture.nativeElement.querySelector('app-side-panel') as HTMLElement;
      expect(document.activeElement).not.toBe(document.body);
      expect(panel.contains(document.activeElement)).toBe(true);
    });

    it('should close the panel on Escape', async () => {
      await create();
      await openFirst();
      expect(title()).toBe('apple');

      pressEscape();
      await settle();

      expect(title()).toBe('Overview');
    });

    it('should show the add form above the empty list on a phone, with no Back or Close', async () => {
      api.getTags.mockReturnValue(of([]));

      await create();

      const panel = fixture.nativeElement.querySelector('app-side-panel') as HTMLElement;
      expect(panel.className).toContain('order-first');
      expect(text()).toContain('No tags yet');
      expect(button('Back')).toBeUndefined();
      expect(button('Close')).toBeUndefined();
    });
  });

  it('should make the section heading focusable from the template', () => {
    const heading = fixture.nativeElement.querySelector('h2') as HTMLElement;

    expect(heading.getAttribute('tabindex')).toBe('-1');
  });

  describe('a slow save that finishes after another panel was opened (PF-1185)', () => {
    const discard = (): void => confirmation.confirm.mock.lastCall![0].accept!();

    it.each(['save', 'delete'] as const)(
      'should leave the other panel and its edits alone after %s',
      async (action) => {
        await create();
        const response = new Subject<never>();
        api.updateTag.mockReturnValue(response);
        api.deleteTag.mockReturnValue(response);
        rows()[0].click();
        await settle();
        makeDirty();
        if (action === 'save') save();
        else {
          button('Delete tag')!.click();
          discard();
        }
        rows()[1].click();
        discard();
        await settle();
        const opened = selected();
        makeDirty();
        api.getTags.mockClear();

        response.next(undefined as never);
        response.complete();
        await settle();

        expect(opened).toBeTruthy();
        expect(selected()).toBe(opened);
        expect(guard.dirty()).toBe(true);
        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(api.getTags).toHaveBeenCalledTimes(1);
      },
    );

    it('should show a failed save as a message, not inside the other panel', async () => {
      await create();
      const response = new Subject<never>();
      api.updateTag.mockReturnValue(response);
      rows()[0].click();
      await settle();
      makeDirty();
      save();
      rows()[1].click();
      discard();
      await settle();

      response.error({ status: 400, error: { detail: 'Not allowed' } });
      await settle();

      expect(toast.error).toHaveBeenCalledExactlyOnceWith('Not allowed');
      expect(fixture.nativeElement.querySelector('aside').textContent).not.toContain('Not allowed');
    });
  });
});
