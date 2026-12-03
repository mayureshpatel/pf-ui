import { vi } from 'vitest';
import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SidePanelComponent } from './side-panel.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SidePanelComponent],
  template: `
    <app-side-panel
      [title]="title()"
      [headingLevel]="headingLevel()"
      [saving]="saving()"
      [valid]="valid()"
      [showDelete]="showDelete()"
      [showFooter]="showFooter()"
      [showClose]="showClose()"
      [sheet]="sheet()"
      [submitOnEnter]="submitOnEnter()"
      [invalidSaveFocusable]="invalidSaveFocusable()"
      (save)="saved()"
      (closePanel)="closed()"
      (delete)="deleted()"
    >
      <p data-testid="body">body</p>
    </app-side-panel>
  `,
})
class HostComponent {
  title = signal('Edit transaction');
  headingLevel = signal<2 | 3>(3);
  saving = signal(false);
  valid = signal(true);
  showDelete = signal(true);
  showFooter = signal(true);
  showClose = signal(true);
  sheet = signal(true);
  submitOnEnter = signal(false);
  invalidSaveFocusable = signal(false);
  panel = viewChild(SidePanelComponent);
  saved = vi.fn();
  closed = vi.fn();
  deleted = vi.fn();
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SidePanelComponent],
  template: `<app-side-panel title="No focus" [moveFocus]="false"><p>body</p></app-side-panel>`,
})
class NoFocusHostComponent {}

describe('SidePanelComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const q = <T extends HTMLElement>(s: string): T => fixture.nativeElement.querySelector(s) as T;
  const button = (name: RegExp): HTMLButtonElement | undefined =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      name.test((b.textContent ?? '') + (b.getAttribute('aria-label') ?? '')),
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should be a labelled complementary region with the title as its heading and the projected body', () => {
    expect(q('aside').getAttribute('aria-label')).toBe('Edit transaction');
    expect(q('h3').textContent?.trim()).toBe('Edit transaction');
    expect(q('[data-testid="body"]').textContent).toBe('body');
  });

  it('should render the title as an h3 by default and as an h2 when asked', () => {
    expect(q('h3').textContent?.trim()).toBe('Edit transaction');
    expect(fixture.nativeElement.querySelector('h2')).toBeNull();

    host.headingLevel.set(2);
    fixture.detectChanges();

    expect(q('h2').textContent?.trim()).toBe('Edit transaction');
    expect(fixture.nativeElement.querySelector('h3')).toBeNull();
  });

  it('should emit save, close and delete from their buttons', () => {
    button(/Save changes/)?.click();
    button(/Close/)?.click();
    button(/Delete/)?.click();

    expect(host.saved).toHaveBeenCalledTimes(1);
    expect(host.closed).toHaveBeenCalledTimes(1);
    expect(host.deleted).toHaveBeenCalledTimes(1);
  });

  it('should hide Delete when not offered and disable Save while invalid or saving', () => {
    host.showDelete.set(false);
    host.valid.set(false);
    fixture.detectChanges();

    expect(button(/Delete/)).toBeUndefined();
    expect(button(/Save changes/)?.disabled).toBe(true);
  });

  it('should keep Save focusable while saving, ignore its clicks and mark it aria-disabled', () => {
    host.saving.set(true);
    fixture.detectChanges();
    const save = button(/Saving/);

    save?.focus();
    save?.click();

    expect(save?.disabled).toBe(false);
    expect(save?.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(save);
    expect(host.saved).not.toHaveBeenCalled();
  });

  it('should keep an invalid Save focusable and still emit when invalidSaveFocusable is set', () => {
    host.valid.set(false);
    host.invalidSaveFocusable.set(true);
    fixture.detectChanges();
    const save = button(/Save changes/);

    save?.click();

    expect(save?.disabled).toBe(false);
    expect(save?.getAttribute('aria-disabled')).toBe('true');
    expect(host.saved).toHaveBeenCalledTimes(1);
  });

  describe('Enter to save', () => {
    const pressEnter = (target: Element): void => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    };

    const addInput = (type = 'text', role?: string): HTMLInputElement => {
      const input = document.createElement('input');
      input.type = type;
      if (role) input.setAttribute('role', role);
      q('[data-testid="body"]').appendChild(input);
      return input;
    };

    it('should save on Enter in a text field when the host opts in and the form is valid', () => {
      host.submitOnEnter.set(true);
      fixture.detectChanges();

      pressEnter(addInput());

      expect(host.saved).toHaveBeenCalledTimes(1);
    });

    it('should not save on Enter when the host has not opted in', () => {
      pressEnter(addInput());

      expect(host.saved).not.toHaveBeenCalled();
    });

    it('should not save on Enter while invalid, in a checkbox or in a combobox', () => {
      host.submitOnEnter.set(true);
      fixture.detectChanges();

      pressEnter(addInput('checkbox'));
      pressEnter(addInput('text', 'combobox'));
      host.valid.set(false);
      fixture.detectChanges();
      pressEnter(addInput());

      expect(host.saved).not.toHaveBeenCalled();
    });
  });

  it('should keep the footer docked at the bottom of the sheet while a long body scrolls', () => {
    const aside = q('aside');
    q('[data-testid="body"]').style.height = '3000px';
    const footer = button(/Save changes/)!.parentElement as HTMLElement;

    const bottomGap = (): number =>
      Math.abs(aside.getBoundingClientRect().bottom - footer.getBoundingClientRect().bottom);

    expect(aside.scrollHeight).toBeGreaterThan(aside.clientHeight);
    expect(bottomGap()).toBeLessThanOrEqual(1);
    for (const scrollTop of [500, aside.scrollHeight]) {
      aside.scrollTop = scrollTop;
      const r = aside.getBoundingClientRect();
      const under = document.elementFromPoint(r.left + r.width / 2, r.bottom - 4);
      expect(bottomGap()).toBeLessThanOrEqual(1);
      expect(footer.contains(under)).toBe(true);
    }
  });

  it('should hide the Save and Delete footer when showFooter is false', () => {
    host.showFooter.set(false);
    fixture.detectChanges();

    expect(button(/Save changes/)).toBeUndefined();
    expect(button(/Delete/)).toBeUndefined();
    expect(button(/Close/)).toBeTruthy();
  });

  it('should close on Escape', () => {
    q('aside').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(host.closed).toHaveBeenCalledTimes(1);
  });

  describe('focus management', () => {
    it('should move focus into the panel when it opens and give it back when it closes', () => {
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      trigger.focus();
      const second = TestBed.createComponent(HostComponent);

      second.detectChanges();

      expect(second.nativeElement.querySelector('aside').contains(document.activeElement)).toBe(
        true,
      );

      second.destroy();

      expect(document.activeElement).toBe(trigger);
      trigger.remove();
    });
  });

  describe('nested widgets', () => {
    it('should not close when Escape was already handled by a widget inside the panel', () => {
      const body = q<HTMLElement>('[data-testid="body"]');
      body.addEventListener('keydown', (e: Event): void => e.preventDefault());

      body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );

      expect(host.closed).not.toHaveBeenCalled();
    });

    it('should give the Save button enough contrast for white text', () => {
      expect(button(/Save changes/)?.className).toContain('bg-primary-700');
    });
  });

  describe('persistent-panel inputs', () => {
    it('should hide the Close button when showClose is false', () => {
      host.showClose.set(false);
      fixture.detectChanges();

      expect(button(/Close/)).toBeUndefined();
    });

    it('should be an in-flow block, not a fixed full-screen sheet, when sheet is false', () => {
      expect(q('aside').className).toContain('fixed');

      host.sheet.set(false);
      fixture.detectChanges();

      expect(q('aside').className).not.toContain('fixed');
      expect(q('aside').className).not.toContain('inset-0');
      expect(q('aside').className).toContain('rounded-xl');
    });

    it('should take focus after first render by default', async () => {
      await fixture.whenStable();
      expect(document.activeElement).toBe(q('aside'));
    });

    it('should not take focus after first render when moveFocus is false', async () => {
      (document.activeElement as HTMLElement | null)?.blur();

      const quiet = TestBed.createComponent(NoFocusHostComponent);
      quiet.detectChanges();
      await quiet.whenStable();

      expect(document.activeElement).not.toBe(quiet.nativeElement.querySelector('aside'));
    });

    it('should focus the aside when focus() is called', () => {
      (document.activeElement as HTMLElement | null)?.blur();

      host.panel()!.focus();

      expect(document.activeElement).toBe(q('aside'));
    });
  });

  describe('modal sheet (PF-944)', () => {
    const mockViewport = (wide: boolean): { change: (matches: boolean) => void } => {
      let listener: ((event: { matches: boolean }) => void) | undefined;
      vi.spyOn(window, 'matchMedia').mockReturnValue({
        matches: wide,
        addEventListener: (_: string, fn: (event: { matches: boolean }) => void): void => {
          listener = fn;
        },
        removeEventListener: (): void => undefined,
      } as unknown as MediaQueryList);
      return { change: (matches: boolean): void => listener?.({ matches }) };
    };

    const open = (): ComponentFixture<HostComponent> => {
      const opened = TestBed.createComponent(HostComponent);
      opened.detectChanges();
      return opened;
    };

    afterEach(() => vi.restoreAllMocks());

    it('should be a modal dialog and make the rest of the page inert below the lg breakpoint', () => {
      mockViewport(false);

      const narrow = open();
      const aside: HTMLElement = narrow.nativeElement.querySelector('aside');

      expect(aside.getAttribute('role')).toBe('dialog');
      expect(aside.getAttribute('aria-modal')).toBe('true');
      expect(aside.getAttribute('aria-label')).toBe('Edit transaction');
    });

    it('should mark the outside siblings inert and lift them when the panel closes', () => {
      mockViewport(false);
      const outside = document.createElement('div');
      document.body.appendChild(outside);
      const wrapper = document.createElement('section');
      const beside = document.createElement('button');
      wrapper.appendChild(beside);
      document.body.appendChild(wrapper);

      const narrow = TestBed.createComponent(HostComponent);
      wrapper.appendChild(narrow.nativeElement);
      narrow.detectChanges();

      expect(beside.hasAttribute('inert')).toBe(true);
      expect(outside.hasAttribute('inert')).toBe(false);

      narrow.destroy();

      expect(beside.hasAttribute('inert')).toBe(false);
      outside.remove();
      wrapper.remove();
    });

    it('should leave the global toast and confirm dialog reachable while the sheet is open', () => {
      mockViewport(false);
      const wrapper = document.createElement('section');
      const confirm = document.createElement('p-confirmdialog');
      const toast = document.createElement('p-toast');
      wrapper.append(confirm, toast);
      document.body.appendChild(wrapper);

      const narrow = TestBed.createComponent(HostComponent);
      wrapper.appendChild(narrow.nativeElement);
      narrow.detectChanges();

      expect(confirm.hasAttribute('inert')).toBe(false);
      expect(toast.hasAttribute('inert')).toBe(false);
      wrapper.remove();
    });

    it('should stay a docked complementary region with nothing inert from lg up', () => {
      mockViewport(true);
      const wrapper = document.createElement('section');
      const beside = document.createElement('button');
      wrapper.appendChild(beside);
      document.body.appendChild(wrapper);

      const wide = TestBed.createComponent(HostComponent);
      wrapper.appendChild(wide.nativeElement);
      wide.detectChanges();
      const aside: HTMLElement = wide.nativeElement.querySelector('aside');

      expect(aside.hasAttribute('role')).toBe(false);
      expect(aside.hasAttribute('aria-modal')).toBe(false);
      expect(beside.hasAttribute('inert')).toBe(false);
      wrapper.remove();
    });

    it('should release the page when the viewport widens', () => {
      const viewport = mockViewport(false);
      const wrapper = document.createElement('section');
      const beside = document.createElement('button');
      wrapper.appendChild(beside);
      document.body.appendChild(wrapper);
      const narrow = TestBed.createComponent(HostComponent);
      wrapper.appendChild(narrow.nativeElement);
      narrow.detectChanges();
      expect(beside.hasAttribute('inert')).toBe(true);

      viewport.change(true);
      narrow.detectChanges();

      expect(beside.hasAttribute('inert')).toBe(false);
      expect(narrow.nativeElement.querySelector('aside').hasAttribute('role')).toBe(false);
      wrapper.remove();
    });

    it('should give Close, Delete and Save a 44px minimum below lg, and Delete a dark border', () => {
      mockViewport(false);

      const narrow = open();
      const buttons = Array.from<HTMLButtonElement>(
        narrow.nativeElement.querySelectorAll('button'),
      );

      expect(buttons).toHaveLength(3);
      for (const control of buttons.slice(1)) {
        expect(control.className).toContain('max-lg:min-h-11');
      }
      expect(buttons[0].className).toContain('max-lg:size-11');
      expect(buttons[0].getAttribute('aria-label')).toBe('Close');
      expect(buttons[0].querySelector('.pi-times')).toBeTruthy();
      expect(buttons[1].className).toContain('dark:border-rose-800');
    });
  });

  it('should cap a sheet at a readable width from tablet widths up (PF-962)', () => {
    const aside = fixture.nativeElement.querySelector('aside') as HTMLElement;
    expect(aside.className).toContain('md:max-w-lg');
    expect(aside.className).toContain('md:left-auto');
  });
});
