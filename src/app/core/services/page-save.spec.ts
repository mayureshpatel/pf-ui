import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, Mock, vi } from 'vitest';
import { PageSave } from './page-save';
import { ToastService } from './toast.service';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class PageComponent {
  readonly changes = new PageSave();
}

describe('PageSave', () => {
  let fixture: ComponentFixture<PageComponent>;
  let changes: PageSave;
  let toast: { success: Mock; error: Mock; warn: Mock };

  beforeEach(() => {
    toast = { success: vi.fn(), error: vi.fn(), warn: vi.fn() };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: ToastService, useValue: toast }] });
    fixture = TestBed.createComponent(PageComponent);
    changes = fixture.componentInstance.changes;
  });

  const refused = (error: object): Observable<never> => throwError(() => error);

  it('is busy until the request finishes, then shows one message and calls the page', () => {
    const request = new Subject<number>();
    const onDone = vi.fn();
    changes.run(() => request, { success: 'Saved', fallback: 'Failed', onDone });
    expect(changes.saving()).toBe(true);
    expect(toast.success).not.toHaveBeenCalled();

    request.next(7);
    request.complete();

    expect(changes.saving()).toBe(false);
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Saved');
    expect(onDone).toHaveBeenCalledExactlyOnceWith(7);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('can word the success from the result', () => {
    changes.run(() => of(3), { success: (n) => `${n} added`, fallback: 'Failed' });
    expect(toast.success).toHaveBeenCalledWith('3 added');
  });

  it('shows an error when only part of the work succeeded, and still calls the page', () => {
    const onDone = vi.fn();
    const options = {
      success: 'All added',
      incomplete: (failed: number): string | null => (failed > 0 ? `${failed} failed` : null),
      fallback: 'Failed',
      onDone,
    };
    changes.run(() => of(2), options);
    changes.run(() => of(0), options);

    expect(toast.error.mock.calls).toEqual([['2 failed']]);
    expect(toast.success.mock.calls).toEqual([['All added']]);
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it('shows nothing when the page has no success message for the result', () => {
    const onDone = vi.fn();
    changes.run(() => of(0), { success: () => null, fallback: 'Failed', onDone });

    expect(toast.success).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith(0);
  });

  it('adds a second line to the success message when asked', () => {
    changes.run(() => of(7), { success: 'Done', detail: 'seven', fallback: 'Failed' });

    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Done', 'seven');
  });

  it('adds an action button to the success message when asked', () => {
    const action = { label: 'Undo', run: vi.fn() };
    changes.run(() => of(7), { success: 'Done', fallback: 'Failed', action: () => action });

    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Done', undefined, action);
  });

  it("shows the server's reason, or the fallback without one", () => {
    const options = { success: 'Saved', fallback: 'Failed' };
    changes.run(() => refused({ error: { detail: 'Name is taken' } }), options);
    changes.run(() => refused({ error: null }), options);

    expect(toast.error.mock.calls).toEqual([['Name is taken'], ['Failed']]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(changes.saving()).toBe(false);
  });

  it('warns instead of reporting success when the result asks for it', () => {
    const onDone = vi.fn();
    const options = {
      success: 'Saved',
      warning: (ok: boolean) => (ok ? null : { message: 'Partly saved', detail: 'Try again.' }),
      fallback: 'Failed',
      onDone,
    };
    changes.run(() => of(false), options);
    changes.run(() => of(true), options);

    expect(toast.warn.mock.calls).toEqual([['Partly saved', 'Try again.']]);
    expect(toast.success.mock.calls).toEqual([['Saved']]);
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it('leaves a success to the page while it is open, and shows it after the page closes', () => {
    const request = new Subject<number>();
    const options = { success: 'Saved', shownOnPage: () => true, fallback: 'Failed' };
    changes.run(() => of(1), options);
    expect(toast.success).not.toHaveBeenCalled();

    changes.run(() => request, options);
    fixture.destroy();
    request.next(1);

    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Saved');
  });

  it('can replace the reason for a particular error', () => {
    const options = {
      success: 'Saved',
      fallback: 'Failed',
      reason: (error: { status: number }): string | null => (error.status === 404 ? 'Gone' : null),
    };
    changes.run(() => refused({ status: 404, error: { detail: 'Not found' } }), options);
    changes.run(() => refused({ status: 400, error: { detail: 'Too long' } }), options);

    expect(toast.error.mock.calls).toEqual([['Gone'], ['Too long']]);
  });

  it('shows no message when the page shows the failure itself', () => {
    const error = { status: 400, error: { detail: 'Too long' } };
    const onFail = vi.fn().mockReturnValue(true);
    changes.run(() => refused(error), { success: 'Saved', fallback: 'Failed', onFail });

    expect(onFail).toHaveBeenCalledExactlyOnceWith(error, 'Too long');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('still shows the message when the page only reacts to the failure', () => {
    const onFail = vi.fn().mockReturnValue(false);
    changes.run(() => refused({}), { success: 'Saved', fallback: 'Failed', onFail });

    expect(onFail).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('Failed');
  });

  it('sends nothing on a second call while busy, and works again afterwards', () => {
    const first = new Subject<void>();
    const second = vi.fn(() => of(undefined));
    const options = { success: 'Saved', fallback: 'Failed' };
    changes.run(() => first, options);
    changes.run(second, options);
    expect(second).not.toHaveBeenCalled();

    first.complete();
    changes.run(second, options);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('finishes after the page closes and shows the result without calling the page', () => {
    const request = new Subject<void>();
    const onDone = vi.fn();
    changes.run(() => request, { success: 'Saved', fallback: 'Failed', onDone });

    fixture.destroy();
    expect(request.observed).toBe(true);
    request.next();
    request.complete();

    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Saved');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('shows the reason after the page closes, even if the page would have shown it', () => {
    const request = new Subject<void>();
    const onFail = vi.fn().mockReturnValue(true);
    changes.run(() => request, { success: 'Saved', fallback: 'Failed', onFail });

    fixture.destroy();
    request.error({ error: { detail: 'Name is taken' } });

    expect(onFail).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith('Name is taken');
  });
});
