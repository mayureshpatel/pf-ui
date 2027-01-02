import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { vi } from 'vitest';
import { App } from './app';
import { deleteQuestion } from '@shared/utils/delete-question';
import { FinancePreset } from './custom-presets';

describe('App', () => {
  const serverUnreachable = signal(false);
  const restoreSession = vi.fn<() => Promise<boolean>>();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        MessageService,
        ConfirmationService,
        { provide: AuthService, useValue: { serverUnreachable, restoreSession } },
      ],
    }).compileComponents();
    serverUnreachable.set(false);
    restoreSession.mockReset();
  });

  describe('startup', () => {
    let frame: HTMLElement;

    beforeEach(() => {
      frame = document.createElement('div');
      frame.id = 'startup-frame';
      document.body.append(frame);
    });

    afterEach(() => frame.remove());

    it('keeps the loading frame until the first page is ready', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      expect(frame.isConnected).toBe(true);

      await TestBed.inject(Router).navigateByUrl('/');

      expect(frame.isConnected).toBe(false);
    });

    it('replaces the loading frame with the outage message and retries once at a time', async () => {
      serverUnreachable.set(true);
      let answer: (signedIn: boolean) => void = () => undefined;
      restoreSession.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      const button = (): HTMLButtonElement => page.querySelector('app-page-error-state button')!;

      expect(frame.isConnected).toBe(false);
      expect(page.querySelector('h2')?.textContent).toContain("Can't reach the server");

      button().click();
      await fixture.whenStable();
      expect(button().disabled).toBe(true);
      expect(restoreSession).toHaveBeenCalledOnce();

      serverUnreachable.set(false);
      answer(true);
      await fixture.whenStable();

      expect(page.querySelector('app-page-error-state')).toBeNull();
    });
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the router outlet', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
  });

  describe('shared confirm dialog accessible name', () => {
    function unnamedAlertDialogs(): string[] {
      return Array.from(document.querySelectorAll<HTMLElement>('[role="alertdialog"]'))
        .filter((el) => {
          const labelledBy = el.getAttribute('aria-labelledby');
          const labelEl = labelledBy ? document.getElementById(labelledBy) : null;
          const named = !!el.getAttribute('aria-label')?.trim() || !!labelEl?.textContent?.trim();
          return !named;
        })
        .map((el) => el.outerHTML.slice(0, 120));
    }

    it('should not leave an unnamed alertdialog in the page while closed', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();

      expect(unnamedAlertDialogs()).toEqual([]);
    });

    it('should not leave an unnamed alertdialog in the page while a confirmation is open', async () => {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();

      TestBed.inject(ConfirmationService).confirm({
        header: 'Delete tag?',
        message: 'This cannot be undone.',
      });
      fixture.detectChanges();
      await fixture.whenStable();

      expect(unnamedAlertDialogs()).toEqual([]);
    });
  });

  it('should focus Cancel in a delete question, and cancel on Escape', async () => {
    const accept = vi.fn();
    const reject = vi.fn();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    TestBed.inject(ConfirmationService).confirm({
      ...deleteQuestion({ title: 'Delete tag?', message: 'Delete the Trip tag?', accept }),
      reject,
    });
    fixture.detectChanges();

    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain('Cancel'));
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
    );
    await vi.waitFor(() => expect(reject).toHaveBeenCalledOnce());
    expect(accept).not.toHaveBeenCalled();
    fixture.destroy();
  });

  describe('with the app theme', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [providePrimeNG({ theme: { preset: FinancePreset } })],
      });
    });

    it.skipIf(/jsdom/i.test(navigator.userAgent))(
      'should keep a side margin around a confirmation on a phone',
      async () => {
        const { page } = await import('vitest/browser');
        await page.viewport(375, 812);
        try {
          const fixture = TestBed.createComponent(App);
          await fixture.whenStable();

          TestBed.inject(ConfirmationService).confirm({
            header: 'Discard import?',
            message: 'The files you chose and any edits you made will be lost. Discard them?',
            acceptLabel: 'Discard',
            rejectLabel: 'Keep importing',
          });
          fixture.detectChanges();
          await fixture.whenStable();

          const box = await vi.waitFor((): DOMRect => {
            const el = document.querySelector<HTMLElement>('.p-confirmdialog');
            const rect = el?.getBoundingClientRect();
            if (!el || !rect || rect.width === 0) throw new Error('not shown yet');
            if (Math.abs(rect.width - el.offsetWidth) > 0.5) throw new Error('still animating');
            return rect;
          });
          expect(box.left).toBeGreaterThanOrEqual(12);
          expect(box.right).toBeLessThanOrEqual(375 - 12);
          fixture.destroy();
        } finally {
          await page.viewport(1280, 800);
        }
      },
    );
  });

  describe('action toast (PF-966)', () => {
    it.each([
      ['success', 'pi-check-circle'],
      ['error', 'pi-times-circle'],
    ])('should show an icon that matches a %s message (PF-1177)', async (severity, icon) => {
      const fixture = TestBed.createComponent(App);
      const messages = TestBed.inject(MessageService);
      fixture.detectChanges();

      messages.add({ severity, summary: 'Linked', life: 60000, key: 'action' });
      await fixture.whenStable();
      fixture.detectChanges();

      await vi.waitFor(() =>
        expect(document.querySelector(`.p-toast-message .${icon}`)).not.toBeNull(),
      );
      messages.clear();
    });

    it('should show the detail and a Close button next to the action', async () => {
      const fixture = TestBed.createComponent(App);
      const messages = TestBed.inject(MessageService);
      fixture.detectChanges();

      messages.add({
        severity: 'success',
        summary: 'Dismissed',
        detail: 'Hulu is hidden',
        life: 60000,
        key: 'action',
        data: { action: { label: 'Undo', run: () => undefined } },
      });
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 100));
      fixture.detectChanges();

      const toast = Array.from(document.querySelectorAll<HTMLElement>('.p-toast')).find((t) =>
        t.querySelector('.p-toast-message'),
      ) as HTMLElement;
      expect(toast.textContent).toContain('Hulu is hidden');
      const labels = Array.from(toast.querySelectorAll('button')).map(
        (b) => b.getAttribute('aria-label') ?? (b.textContent ?? '').trim(),
      );
      expect(labels).toContain('Undo');
      expect(labels).toContain('Close');
      messages.clear();
    });
  });

  it('should give the accept and reject buttons a 44px phone height even with a per-call style class (PF-966)', () => {
    const fixture = TestBed.createComponent(App);
    const pt = (
      fixture.componentInstance as unknown as {
        confirmDialogPt: Record<string, { root: { class: string } }>;
      }
    ).confirmDialogPt;

    expect(pt['pcAcceptButton'].root.class).toContain('max-lg:min-h-11');
    expect(pt['pcRejectButton'].root.class).toContain('max-lg:min-h-11');
    expect(pt['pcCloseButton'].root.class).toContain('max-lg:size-11');
  });
});
