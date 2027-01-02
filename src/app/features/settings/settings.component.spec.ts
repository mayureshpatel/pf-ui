import { vi, Mocked } from 'vitest';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import {
  ActivatedRoute,
  Event as RouterEvent,
  NavigationEnd,
  NavigationStart,
  Params,
  Router,
} from '@angular/router';
import { Subject } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { SettingsComponent } from './settings.component';
import { SettingsGuard } from './settings.guard';
import { CategoryRulesComponent } from './category-rules/category-rules.component';
import { TagsComponent } from './tags/tags.component';

@Component({
  selector: 'app-category-rules',
  standalone: true,
  template: '<p>rules section</p>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class RulesStubComponent {}
@Component({
  selector: 'app-tags',
  standalone: true,
  template: '<p>tags section</p>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TagsStubComponent {}

describe('SettingsComponent', () => {
  let fixture: ComponentFixture<SettingsComponent>;
  let component: SettingsComponent;
  let router: Mocked<Pick<Router, 'navigate'>> & { events: Subject<RouterEvent> };
  let location: { back: ReturnType<typeof vi.fn>; forward: ReturnType<typeof vi.fn> };
  let confirmation: Mocked<Pick<ConfirmationService, 'confirm'>>;
  let queryParams: Subject<Params>;
  let snapshotParams: Params;

  async function create(params: Params = {}): Promise<void> {
    snapshotParams = params;
    fixture = TestBed.createComponent(SettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (): string => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const navButton = (label: string): HTMLButtonElement =>
    (Array.from(fixture.nativeElement.querySelectorAll('nav button')) as HTMLButtonElement[]).find(
      (b) => b.textContent?.trim() === label,
    )!;

  beforeEach(async () => {
    queryParams = new Subject<Params>();
    snapshotParams = {};
    router = { navigate: vi.fn().mockResolvedValue(true), events: new Subject<RouterEvent>() };
    location = { back: vi.fn(), forward: vi.fn() };
    confirmation = { confirm: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        { provide: Router, useValue: router },
        { provide: Location, useValue: location },
        {
          provide: ActivatedRoute,
          useValue: {
            get snapshot() {
              return { queryParams: snapshotParams };
            },
            queryParams,
          },
        },
        { provide: ConfirmationService, useValue: confirmation },
      ],
    })
      .overrideComponent(SettingsComponent, {
        remove: { imports: [CategoryRulesComponent, TagsComponent] },
        add: { imports: [RulesStubComponent, TagsStubComponent] },
      })
      .compileComponents();
  });

  it('should open on category rules by default', async () => {
    await create();

    expect(component.section()).toBe('rules');
    expect(text()).toContain('rules section');
    expect(text()).toContain('Settings');
  });

  it('should fall back for an unknown section and honour a known one', async () => {
    await create({ section: 'nope' });
    const fallback = component.section();
    fixture.destroy();
    await create({ section: 'tags' });

    expect(fallback).toBe('rules');
    expect(component.section()).toBe('tags');
    expect(text()).toContain('tags section');
  });

  it('should send an old merchant rules link to the Merchants page without a history entry', async () => {
    await create({ section: 'merchant-rules' });

    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/merchants'], {
      queryParams: { view: 'rules' },
      replaceUrl: true,
    });
  });

  it('should follow Back or Forward to the old merchant rules section onto the Merchants page', async () => {
    await create();

    queryParams.next({ section: 'merchant-rules' });

    expect(router.navigate).toHaveBeenLastCalledWith(['/merchants'], {
      queryParams: { view: 'rules' },
      replaceUrl: true,
    });
    expect(component.section()).toBe('rules');
  });

  it('should ask before leaving a dirty section', async () => {
    await create({ section: 'tags' });
    fixture.debugElement.injector.get(SettingsGuard).register(() => true);

    navButton('Category rules').click();
    const stayed = component.section();
    confirmation.confirm.mock.calls[0][0].accept!();

    expect(confirmation.confirm).toHaveBeenCalledTimes(1);
    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
    expect(stayed).toBe('tags');
    expect(component.section()).toBe('rules');
  });

  it('should hydrate from the URL and write every change back', async () => {
    await create();

    navButton('Tags').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.section()).toBe('tags');
    expect(router.navigate).toHaveBeenLastCalledWith([], { queryParams: { section: 'tags' } });
    expect(navButton('Tags').getAttribute('aria-current')).toBe('page');
  });

  it('should show appearance when chosen', async () => {
    await create();

    navButton('Appearance').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-appearance-settings')).not.toBeNull();
  });

  it('should follow the URL on browser back without writing it again', async () => {
    await create({ section: 'tags' });
    router.navigate.mockClear();

    queryParams.next({ section: 'appearance' });
    fixture.detectChanges();

    expect(component.section()).toBe('appearance');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('should leave a clean section without asking', async () => {
    await create();
    fixture.debugElement.injector.get(SettingsGuard).register(() => false);

    navButton('Tags').click();

    expect(confirmation.confirm).not.toHaveBeenCalled();
    expect(component.section()).toBe('tags');
  });

  it('should ask before leaving a dirty section, stay when kept and leave when discarded', async () => {
    await create();
    fixture.debugElement.injector.get(SettingsGuard).register(() => true);

    navButton('Tags').click();
    const stayed = component.section();
    confirmation.confirm.mock.calls[0][0].accept!();

    expect(confirmation.confirm).toHaveBeenCalledTimes(1);
    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
    expect(stayed).toBe('rules');
    expect(component.section()).toBe('tags');
  });

  it('should put the URL back when browser back leaves a dirty section and is kept', async () => {
    await create({ section: 'rules' });
    fixture.debugElement.injector.get(SettingsGuard).register(() => true);
    router.navigate.mockClear();

    queryParams.next({ section: 'tags' });
    const reject = confirmation.confirm.mock.calls[0][0].reject!;
    reject();

    expect(component.section()).toBe('rules');
    expect(router.navigate).toHaveBeenCalledWith([], {
      queryParams: { section: 'rules' },
      replaceUrl: true,
    });
  });

  it('should let a clean page be left without asking', async () => {
    await create();
    fixture.debugElement.injector.get(SettingsGuard).register(() => false);

    const allowed = await component.canLeave();

    expect(allowed).toBe(true);
    expect(confirmation.confirm).not.toHaveBeenCalled();
  });

  it('should ask before leaving the page with unsaved changes and follow the answer', async () => {
    await create();
    fixture.debugElement.injector.get(SettingsGuard).register(() => true);

    const kept = component.canLeave();
    confirmation.confirm.mock.calls[0][0].reject!();
    const discarded = component.canLeave();
    confirmation.confirm.mock.calls[1][0].accept!();

    expect(await kept).toBe(false);
    expect(await discarded).toBe(true);
    expect(confirmation.confirm.mock.calls[0][0].header).toBe('Discard changes?');
  });

  it('should leave without asking while a save is running, but still warn when the tab closes', async () => {
    await create({ section: 'rules' });
    fixture.debugElement.injector.get(SettingsGuard).register(
      () => true,
      () => true,
    );
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);

    const allowed = component.canLeave();
    navButton('Tags').click();

    expect(confirmation.confirm).not.toHaveBeenCalled();
    expect(await allowed).toBe(true);
    expect(component.section()).toBe('tags');
    expect(closing.defaultPrevented).toBe(true);
  });

  it('should warn the browser before it unloads the page with unsaved changes', async () => {
    await create();
    const guard = fixture.debugElement.injector.get(SettingsGuard);
    const unload = (): Event => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event;
    };

    guard.register(() => false);
    const clean = unload();
    guard.register(() => true);
    const dirty = unload();

    expect(clean.defaultPrevented).toBe(false);
    expect(dirty.defaultPrevented).toBe(true);
  });

  describe('keeping edits after browser Back or Forward', () => {
    const dirty = async (): Promise<void> => {
      await create({ section: 'rules' });
      fixture.debugElement.injector.get(SettingsGuard).register(() => true);
      router.events.next(
        new NavigationEnd(3, '/settings?section=rules', '/settings?section=rules'),
      );
      router.navigate.mockClear();
    };
    const pop = (restoredId: number): void => {
      router.events.next(
        new NavigationStart(9, '/settings?section=tags', 'popstate', { navigationId: restoredId }),
      );
      queryParams.next({ section: 'tags' });
    };

    it('should go forward again after Back is kept, adding no history entry', async () => {
      await dirty();

      pop(2);
      confirmation.confirm.mock.calls[0][0].reject!();

      expect(location.forward).toHaveBeenCalledTimes(1);
      expect(location.back).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(component.section()).toBe('rules');
    });

    it('should go back again after Forward is kept', async () => {
      await dirty();

      pop(4);
      confirmation.confirm.mock.calls[0][0].reject!();

      expect(location.back).toHaveBeenCalledTimes(1);
      expect(location.forward).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should leave the history alone and follow the URL when the edits are discarded', async () => {
      await dirty();

      pop(2);
      confirmation.confirm.mock.calls[0][0].accept!();

      expect(component.section()).toBe('tags');
      expect(location.forward).not.toHaveBeenCalled();
      expect(location.back).not.toHaveBeenCalled();
    });
  });

  it('should replace an unknown section in the URL with the one shown, without a history entry', async () => {
    await create({ section: 'nope' });

    expect(router.navigate).toHaveBeenCalledWith([], {
      queryParams: { section: 'rules' },
      replaceUrl: true,
    });
  });

  it('should leave a known or missing section in the URL alone', async () => {
    await create({ section: 'tags' });

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('should move focus to the new section heading after choosing it', async () => {
    await create();

    navButton('Appearance').click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));

    expect(document.activeElement?.tagName).toBe('H2');
    expect(document.activeElement?.textContent).toContain('Appearance');
  });

  it('should keep every section button at least 44px tall', async () => {
    await create();

    expect(navButton('Tags').className).toContain('min-h-11');
  });

  it('should put the section in the page title', async () => {
    await create({ section: 'tags' });

    await new Promise((resolve) => setTimeout(resolve));

    expect(document.title).toBe('Tags · Settings · Personal Finance');
  });

  it('should update the page title when another section is chosen', async () => {
    await create({ section: 'tags' });
    await new Promise((resolve) => setTimeout(resolve));

    navButton('Appearance').click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));

    expect(document.title).toBe('Appearance · Settings · Personal Finance');
  });

  it('should not set the title after the page has been left', async () => {
    await create({ section: 'tags' });
    await new Promise((resolve) => setTimeout(resolve));
    document.title = 'Elsewhere';

    navButton('Appearance').click();
    fixture.detectChanges();
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve));

    expect(document.title).toBe('Elsewhere');
  });
});
