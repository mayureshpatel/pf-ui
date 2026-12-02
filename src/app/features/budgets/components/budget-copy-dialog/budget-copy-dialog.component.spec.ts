import { vi } from 'vitest';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BudgetCopyDialogComponent } from './budget-copy-dialog.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BudgetCopyDialogComponent],
  template: `
    <app-budget-copy-dialog
      [(visible)]="visible"
      fromName="September"
      toName="October"
      [addCount]="addCount()"
      [overwriteCount]="overwriteCount()"
      [preview]="preview()"
      (fill)="filled()"
      (replace)="replaced()"
    />
  `,
})
class HostComponent {
  visible = signal(true);
  addCount = signal(2);
  overwriteCount = signal(1);
  preview = signal({
    adds: [
      { name: 'Travel', to: 100 },
      { name: 'Coffee Shops', to: 60 },
    ],
    overwrites: [{ name: 'Dining Out', from: 200, to: 180 }],
  });
  filled = vi.fn();
  replaced = vi.fn();
}

describe('BudgetCopyDialogComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const button = (name: string): HTMLButtonElement | undefined =>
    Array.from<HTMLButtonElement>(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === name,
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('should name both months and say how many would be added and overwritten', () => {
    expect(document.body.textContent).toContain("Copy September's limits to October?");
    expect(document.body.textContent).toContain('2 new, 1 to overwrite.');
  });

  it('should emit fill and close from Fill gaps', () => {
    button('Fill gaps')?.click();
    fixture.detectChanges();

    expect(host.filled).toHaveBeenCalledTimes(1);
    expect(host.visible()).toBe(false);
  });

  it('should emit replace and close from Replace all', () => {
    button('Replace all')?.click();
    fixture.detectChanges();

    expect(host.replaced).toHaveBeenCalledTimes(1);
    expect(host.visible()).toBe(false);
  });

  it('should close without emitting from Cancel', () => {
    button('Cancel')?.click();
    fixture.detectChanges();

    expect(host.filled).not.toHaveBeenCalled();
    expect(host.replaced).not.toHaveBeenCalled();
    expect(host.visible()).toBe(false);
  });

  it('should disable Fill gaps with nothing to add and Replace all with nothing to change', () => {
    host.addCount.set(0);
    fixture.detectChanges();

    expect(button('Fill gaps')?.disabled).toBe(true);
    expect(button('Replace all')?.disabled).toBe(false);

    host.overwriteCount.set(0);
    fixture.detectChanges();

    expect(button('Replace all')?.disabled).toBe(true);
  });

  describe('default focus target', () => {
    const firstEnabled = (): string | undefined =>
      document.body
        .querySelector<HTMLButtonElement>('.p-dialog-footer button:not([disabled])')
        ?.textContent?.trim();

    it('should be Fill gaps when there are limits to add', () => {
      expect(firstEnabled()).toBe('Fill gaps');
    });

    it('should fall to Replace all, not Cancel, when there is nothing to add but something to overwrite', () => {
      host.addCount.set(0);
      fixture.detectChanges();

      expect(firstEnabled()).toBe('Replace all');
    });
  });

  it('should list each limit it would add and each it would change, with both amounts', () => {
    const text = document.body.querySelector('[data-testid="copy-preview"]')?.textContent ?? '';

    expect(text).toContain('Travel');
    expect(text).toContain('$100.00');
    expect(text).toContain('Coffee Shops');
    expect(text).toContain('Dining Out');
    expect(text).toContain('$200.00 to $180.00');
  });

  it('should show Replace all as the overwriting action', () => {
    const replace = button('Replace all')!;

    expect(replace.className).toContain('p-button-danger');
    expect(replace.className).toContain('p-button-outlined');
  });
});
