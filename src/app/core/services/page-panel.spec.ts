import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, Mock, vi } from 'vitest';
import { PagePanel } from './page-panel';

type Mode = 'overview' | 'item' | 'add';

@Component({
  template: `
    <button id="first">First</button>
    <button id="second">Second</button>
    <aside tabindex="-1">Panel</aside>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PageComponent {
  readonly edited = signal(false);
  readonly saving = signal(false);
  opener: HTMLElement | null = null;
  question: Confirmation = {};
  readonly panel = new PagePanel<Mode>({
    closed: 'overview',
    dirty: (mode) => mode === 'item' && this.edited(),
    focus: () => document.querySelector<HTMLElement>('aside')?.focus(),
    opener: () => this.opener,
    question: () => this.question,
    saving: () => this.saving(),
  });
}

describe('PagePanel', () => {
  let fixture: ComponentFixture<PageComponent>;
  let page: PageComponent;
  let panel: PagePanel<Mode>;
  let confirmation: { confirm: Mock<(c: Confirmation) => void> };
  let replaced: Subject<Confirmation | null>;

  beforeEach(async () => {
    confirmation = { confirm: vi.fn() };
    replaced = new Subject();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ConfirmationService,
          useValue: { ...confirmation, requireConfirmation$: replaced },
        },
      ],
    });
    fixture = TestBed.createComponent(PageComponent);
    page = fixture.componentInstance;
    panel = page.panel;
    await fixture.whenStable();
  });

  const focusOn = (id: string): void => fixture.nativeElement.querySelector(`#${id}`).focus();
  const focused = (): string =>
    document.activeElement?.id || document.activeElement?.tagName.toLowerCase() || '';
  const go = async (mode: Mode, moveFocus?: boolean): Promise<void> => {
    panel.go(mode, moveFocus);
    await fixture.whenStable();
  };

  it('starts closed', () => {
    expect(panel.mode()).toBe('overview');
  });

  it('moves focus into the panel, and back to what opened it on closing', async () => {
    focusOn('first');
    await go('item');
    const inside = focused();
    await go('add');
    await go('overview');

    expect(inside).toBe('aside');
    expect(focused()).toBe('first');
  });

  it('returns to the newest opener, not an earlier one', async () => {
    focusOn('first');
    await go('item');
    await go('overview');
    focusOn('second');
    await go('item');
    await go('overview');

    expect(focused()).toBe('second');
  });

  it('returns to the opener the page names instead of the focused element', async () => {
    page.opener = fixture.nativeElement.querySelector('#second');
    focusOn('first');
    await go('item');
    await go('overview');

    expect(focused()).toBe('second');
  });

  it('puts focus on the panel when the opener is gone', async () => {
    focusOn('first');
    await go('item');
    fixture.nativeElement.querySelector('#first').remove();
    await go('overview');

    expect(focused()).toBe('aside');
  });

  it('puts focus on the panel when told to forget the opener', async () => {
    focusOn('first');
    await go('item');
    panel.forgetOpener();
    await go('overview');

    expect(focused()).toBe('aside');
  });

  it('leaves focus alone when asked to, and when it is already closed', async () => {
    focusOn('second');
    await go('add', false);
    await go('overview', false);
    await go('overview');

    expect(panel.mode()).toBe('overview');
    expect(focused()).toBe('second');
  });

  it('goes straight on when nothing would be lost', async () => {
    const proceed = vi.fn();
    await go('add');
    page.edited.set(true);

    panel.confirmDiscard(proceed);

    expect(panel.dirty()).toBe(false);
    expect(proceed).toHaveBeenCalledOnce();
    expect(confirmation.confirm).not.toHaveBeenCalled();
  });

  it('can ask in the words of the page', async () => {
    await go('item');
    page.edited.set(true);

    panel.confirmDiscard(vi.fn(), { header: 'Pause anyway?', acceptLabel: 'Pause' });

    expect(confirmation.confirm.mock.calls[0][0]).toMatchObject({
      header: 'Pause anyway?',
      acceptLabel: 'Pause',
      rejectLabel: 'Keep editing',
    });
  });

  it('asks before losing edits and goes on only when they are discarded', async () => {
    const proceed = vi.fn();
    await go('item');
    page.edited.set(true);

    panel.confirmDiscard(proceed);

    expect(panel.dirty()).toBe(true);
    expect(proceed).not.toHaveBeenCalled();
    const question = confirmation.confirm.mock.calls[0][0];
    expect(question).toMatchObject({
      header: 'Discard changes?',
      message: 'You have unsaved changes. Discard them?',
      acceptLabel: 'Discard',
      rejectLabel: 'Keep editing',
      defaultFocus: 'reject',
    });
    question.accept!();
    expect(proceed).toHaveBeenCalledOnce();
  });

  it('asks the question the page gives for what would be lost', async () => {
    await go('item');
    page.edited.set(true);
    page.question = { header: 'Discard selection?' };

    panel.confirmDiscard(vi.fn());

    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard selection?');
  });

  it('tells whether the panel has been opened or closed since', async () => {
    await go('add');
    const same = panel.watchSession();
    const before = same();
    await go('add');

    expect(before).toBe(true);
    expect(same()).toBe(false);
    expect(panel.watchSession()()).toBe(true);
  });

  it('lets the page be left without asking when nothing would be lost', async () => {
    expect(await panel.canLeave()).toBe(true);
    expect(confirmation.confirm).not.toHaveBeenCalled();
  });

  it('asks once however often leaving is tried, and answers each time', async () => {
    await go('item');
    page.edited.set(true);

    const first = panel.canLeave();
    const second = panel.canLeave();
    confirmation.confirm.mock.calls[0][0].reject!();
    const third = panel.canLeave();
    confirmation.confirm.mock.calls[1][0].accept!();

    expect(second).toBe(first);
    expect(await first).toBe(false);
    expect(await third).toBe(true);
    expect(confirmation.confirm).toHaveBeenCalledTimes(2);
  });

  it('stays on the page while another question is open', async () => {
    panel.ask({ header: 'Delete?' });

    expect(await panel.canLeave(true)).toBe(false);
    expect(confirmation.confirm).toHaveBeenCalledTimes(1);
  });

  it('counts a question that another dialog replaces as kept', async () => {
    await go('item');
    page.edited.set(true);
    const leaving = panel.canLeave();

    replaced.next({ header: 'Another' });

    expect(await leaving).toBe(false);
    panel.canLeave();
    expect(confirmation.confirm).toHaveBeenCalledTimes(2);
  });

  it('leaves without asking while the edits are being saved', async () => {
    await go('item');
    page.edited.set(true);
    page.saving.set(true);

    expect(await panel.canLeave()).toBe(true);
    expect(confirmation.confirm).not.toHaveBeenCalled();
  });

  it('warns before the tab closes only while there are unsaved edits', async () => {
    const warns = (): boolean => {
      const closing = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(closing);
      return closing.defaultPrevented;
    };
    await go('item');
    const clean = warns();
    page.edited.set(true);
    const edited = warns();
    page.saving.set(true);
    const saving = warns();
    fixture.destroy();

    expect([clean, edited, saving, warns()]).toEqual([false, true, true, false]);
  });
});
