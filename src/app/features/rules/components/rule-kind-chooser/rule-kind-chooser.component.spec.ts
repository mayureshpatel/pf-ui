import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RuleKind } from '../../utils/rule-kind';
import { RuleKindChooserComponent } from './rule-kind-chooser.component';

describe('RuleKindChooserComponent', () => {
  let fixture: ComponentFixture<RuleKindChooserComponent>;
  let component: RuleKindChooserComponent;

  const render = (kind: RuleKind, options?: RuleKind[]): void => {
    fixture.componentRef.setInput('kind', kind);
    if (options) fixture.componentRef.setInput('options', options);
    fixture.detectChanges();
  };
  const radios = (): HTMLInputElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('input[type="radio"]'));
  const labels = (): string[] =>
    Array.from<HTMLLabelElement>(fixture.nativeElement.querySelectorAll('label')).map((l) =>
      (l.textContent ?? '').trim(),
    );

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [RuleKindChooserComponent] });
    fixture = TestBed.createComponent(RuleKindChooserComponent);
    component = fixture.componentInstance;
  });

  it('should be a labelled radio group offering a category rule and a merchant rule', () => {
    render('category');

    const group = fixture.nativeElement.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Kind of rule');
    expect(labels()).toEqual(['Category rule', 'Merchant rule']);
  });

  it('should check the current kind only', () => {
    render('merchant');

    expect(radios().map((r) => r.checked)).toEqual([false, true]);
  });

  it('should offer Both when asked to', () => {
    render('category', ['category', 'merchant', 'both']);

    expect(labels()).toEqual(['Category rule', 'Merchant rule', 'Both']);
  });

  it('should emit the kind that is chosen', () => {
    const chosen = vi.fn();
    component.kindChange.subscribe(chosen);
    render('category');

    radios()[1].click();

    expect(chosen).toHaveBeenCalledWith('merchant');
  });

  it('should keep the current kind marked until the new one is accepted, and ask each time', () => {
    const chosen = vi.fn();
    component.kindChange.subscribe(chosen);
    render('both', ['category', 'merchant', 'both']);

    radios()[0].click();
    fixture.detectChanges();
    expect(radios().map((r) => r.checked)).toEqual([false, false, true]);

    radios()[0].click();
    expect(chosen.mock.calls).toEqual([['category'], ['category']]);
  });

  it('should mark the new kind once it is accepted', () => {
    component.kindChange.subscribe((kind) => fixture.componentRef.setInput('kind', kind));
    render('category');

    radios()[1].click();
    fixture.detectChanges();
    expect(radios().map((r) => r.checked)).toEqual([false, true]);

    radios()[0].click();
    fixture.detectChanges();
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
  });

  it('should group the radios under one name, so the arrow keys move between them', () => {
    render('category', ['category', 'merchant', 'both']);

    const names = new Set(radios().map((r) => r.name));
    expect(names.size).toBe(1);
  });
});
