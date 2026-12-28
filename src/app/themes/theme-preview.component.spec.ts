import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ThemePreviewComponent, loadDerive } from './theme-preview.component';

describe('ThemePreviewComponent (#1583)', () => {
  let fixture: ComponentFixture<ThemePreviewComponent>;
  let c: ThemePreviewComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const frame = () => el().querySelector<HTMLElement>('[data-testid="preview-frame"]')!;

  async function show(id: string): Promise<void> {
    fixture.componentRef.setInput('theme', id);
    fixture.detectChanges();
    await c.rendered;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ThemePreviewComponent] }).compileComponents();
    fixture = TestBed.createComponent(ThemePreviewComponent);
    c = fixture.componentInstance;
  });
  afterEach(() => fixture.destroy());

  it("draws the theme with exactly the derivation's tokens, on its own frame only", async () => {
    await show('trans');
    const d = await loadDerive();
    const want = d.composeTokens('trans', 'dark');
    expect(frame().style.getPropertyValue('--sd-bg-0')).toBe(want['--sd-bg-0']);
    expect(frame().style.getPropertyValue('--hug-accent')).toBe(want['--sd-accent']);
    expect(getComputedStyle(frame()).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(document.documentElement.style.getPropertyValue('--sd-bg-0')).toBe('');
    expect(frame().hidden).toBeFalse();
  });

  it('shows the flag stripes for a flag theme and not for a plain one', async () => {
    await show('trans');
    expect(el().querySelector('.stripes')).not.toBeNull();
    await show('ocean');
    expect(el().querySelector('.stripes')).toBeNull();
    expect(frame().style.getPropertyValue('--sd-flag-stripes')).toBe('');
  });

  it('re-draws in the ramp an admin picks', async () => {
    await show('dark');
    const dark = frame().style.getPropertyValue('--sd-bg-0');
    c.mode.set('light');
    fixture.detectChanges();
    await c.rendered;
    fixture.detectChanges();
    const d = await loadDerive();
    expect(frame().style.getPropertyValue('--sd-bg-0')).toBe(d.composeTokens('dark', 'light')['--sd-bg-0']);
    expect(frame().style.getPropertyValue('--sd-bg-0')).not.toBe(dark);
  });

  it('states the contrast of text, quieter text and links against the page', async () => {
    await show('dark');
    const text = el().querySelector('[data-testid="preview-contrast"]')!.textContent!;
    expect(text).toMatch(/text \d+\.\d:1, quieter text \d+\.\d:1, links \d+\.\d:1/);
    expect(c.contrast()!.text).toBeGreaterThan(4.5);
  });

  it('flags a ratio below 4.5:1', async () => {
    await show('dark');
    c.contrast.set({ text: 12, muted: 3.9, link: 7 });
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="preview-low"]')).not.toBeNull();
  });

  it('says so in words for an id it cannot draw, and draws nothing', async () => {
    await show('no-such-theme');
    expect(el().querySelector('[data-testid="preview-unknown"]')!.textContent).toContain('no-such-theme');
    expect(frame().hidden).toBeTrue();
    expect(frame().style.getPropertyValue('--sd-bg-0')).toBe('');
  });

  it('takes the old theme off when a later one replaces it', async () => {
    await show('trans');
    await show('no-such-theme');
    expect(frame().style.getPropertyValue('--sd-flag-stripes')).toBe('');
    expect(frame().style.getPropertyValue('--hug-bg-0')).toBe('');
  });
});
