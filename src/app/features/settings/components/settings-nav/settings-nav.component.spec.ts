import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SettingsSection } from '../../utils/settings-helpers';
import { SettingsNavComponent } from './settings-nav.component';

describe('SettingsNavComponent', () => {
  let fixture: ComponentFixture<SettingsNavComponent>;

  const buttons = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('nav button'));

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SettingsNavComponent],
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(SettingsNavComponent);
    fixture.componentRef.setInput('section', 'tags');
    fixture.detectChanges();
  });

  it('should list the sections in a labelled nav', () => {
    expect(fixture.nativeElement.querySelector('nav').getAttribute('aria-label')).toBe(
      'Settings sections',
    );
    expect(buttons().map((b) => b.textContent?.trim())).toEqual([
      'Appearance',
      'Category rules',
      'Tags',
    ]);
  });

  it('should mark the active section with aria-current', () => {
    expect(buttons().map((b) => b.getAttribute('aria-current'))).toEqual([null, null, 'page']);
  });

  it('should emit the chosen section', () => {
    const chosen: SettingsSection[] = [];
    fixture.componentInstance.sectionChange.subscribe((s: SettingsSection) => chosen.push(s));

    buttons()[0].click();
    buttons()[1].click();

    expect(chosen).toEqual(['appearance', 'rules']);
  });

  it('should keep Merchant rules after Category rules as a link to the Merchants page', () => {
    const items: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('nav li') as NodeListOf<HTMLElement>,
    ).map((li) => li.textContent?.replace(/\s+/g, ' ').trim() ?? '');
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('nav a');

    expect(items).toEqual(['Appearance', 'Category rules', 'Merchant rules on Merchants', 'Tags']);
    expect(link.getAttribute('href')).toBe('/merchants?view=rules');
  });
  it('should keep every section reachable without sideways scrolling in a phone-wide column', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.width = '343px';
    const list = host.querySelector('ul') as HTMLElement;

    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
    const right = host.getBoundingClientRect().right;
    const links = Array.from(host.querySelectorAll('li')) as HTMLElement[];
    expect(links.every((li) => li.getBoundingClientRect().right <= right + 0.5)).toBe(true);
  });
});
