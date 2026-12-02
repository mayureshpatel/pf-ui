import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FieldInvalidDirective } from './field-invalid.directive';

@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldInvalidDirective],
  template: `
    <div [appFieldInvalid]="invalid()" fieldInputId="inner" [fieldDescribedBy]="describedBy()">
      <span><input id="inner" /></span>
    </div>
  `,
})
class HostComponent {
  invalid = signal(false);
  describedBy = signal<string | null>(null);
}

describe('FieldInvalidDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const inner = (): HTMLInputElement => fixture.nativeElement.querySelector('#inner');

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should leave the inner input alone while the field is valid', () => {
    expect(inner().hasAttribute('aria-invalid')).toBe(false);
    expect(inner().hasAttribute('aria-describedby')).toBe(false);
  });

  it('should mark the inner input invalid and link its description', () => {
    host.invalid.set(true);
    host.describedBy.set('inner-error');
    fixture.detectChanges();

    expect(inner().getAttribute('aria-invalid')).toBe('true');
    expect(inner().getAttribute('aria-describedby')).toBe('inner-error');
  });

  it('should clear both again when the field becomes valid', () => {
    host.invalid.set(true);
    host.describedBy.set('inner-error');
    fixture.detectChanges();

    host.invalid.set(false);
    host.describedBy.set(null);
    fixture.detectChanges();

    expect(inner().hasAttribute('aria-invalid')).toBe(false);
    expect(inner().hasAttribute('aria-describedby')).toBe(false);
  });

  it('should leave a description it did not set alone', () => {
    inner().setAttribute('aria-describedby', 'someone-elses-hint');

    host.invalid.set(true);
    host.describedBy.set('inner-error');
    fixture.detectChanges();
    host.invalid.set(false);
    host.describedBy.set(null);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(inner().hasAttribute('aria-describedby')).toBe(false);

    inner().setAttribute('aria-describedby', 'someone-elses-hint');
    fixture.detectChanges();

    expect(inner().getAttribute('aria-describedby')).toBe('someone-elses-hint');
  });
});
