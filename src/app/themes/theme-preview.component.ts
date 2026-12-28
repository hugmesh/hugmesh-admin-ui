import { Component, ElementRef, computed, effect, input, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { THEME_PRESETS, THEME_RAMPS } from './theme-catalogue';

type Derive = typeof import('./derive/theme-derive');

/** Loaded on first use, so the derivation and its data (about 140 KB) stay out of the admin console's first load. */
let deriveModule: Promise<Derive> | null = null;
export function loadDerive(): Promise<Derive> {
  deriveModule ??= import('./derive/theme-derive');
  return deriveModule;
}

/** Plain names for the ramps, in the order the Studio lists them. */
export const RAMP_LABELS: Readonly<Record<string, string>> = {
  dark: 'Dark', light: 'Light', dawn: 'Dawn', morning: 'Morning', afternoon: 'Afternoon', dusk: 'Dusk',
  evening: 'Evening', 'contrast-dark': 'High contrast, dark', 'contrast-light': 'High contrast, light',
  midnight: 'Midnight',
};

export interface PreviewContrast { readonly text: number; readonly muted: number; readonly link: number; }

/**
 * A small picture of how a theme looks to members (hugmesh-generator#1583), for the admin theme page.
 *
 * The colours are derived in the browser by the same code the host shell uses to apply a member's theme
 * (./derive, held to the Studio by its parity spec), and set as `--sd-*` / `--hug-*` properties on this
 * preview's own frame only, so the admin console around it keeps its own look. It also states the contrast
 * of body text, muted text and links against the page, so an admin can see the WCAG ratio before forcing a
 * theme on anyone. An id the derivation does not know is said so in words, never drawn wrong.
 */
@Component({
  selector: 'hug-theme-preview',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './theme-preview.component.html',
  styleUrl: './theme-preview.component.scss',
})
export class ThemePreviewComponent {
  /** The theme id to show. */
  readonly theme = input.required<string>();

  readonly ramps = THEME_RAMPS;
  readonly rampLabel = (id: string): string => RAMP_LABELS[id] ?? id;
  readonly mode = signal<string>('dark');
  readonly tokens = signal<Record<string, string> | null>(null);
  readonly unknown = signal(false);
  readonly failed = signal(false);
  readonly contrast = signal<PreviewContrast | null>(null);
  readonly label = computed(() => THEME_PRESETS.find((p) => p.id === this.theme())?.label ?? this.theme());
  readonly stripes = computed(() => !!this.tokens()?.['--sd-flag-stripes']);

  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');
  private applied: string[] = [];
  private seq = 0;
  /** The render in flight, for specs to await. */
  rendered: Promise<void> = Promise.resolve();

  constructor() {
    effect(() => {
      const id = this.theme();
      const mode = this.mode();
      this.rendered = this.render(id, mode);
    });
    effect(() => this.paint(this.tokens(), this.frame()?.nativeElement ?? null));
  }

  private async render(id: string, mode: string): Promise<void> {
    const mine = ++this.seq;
    try {
      const d = await loadDerive();
      if (mine !== this.seq) return;
      this.failed.set(false);
      if (!d.isKnownTheme(id)) {
        this.unknown.set(true);
        this.tokens.set(null);
        this.contrast.set(null);
        return;
      }
      const t = d.composeTokens(id, mode);
      const bg = t['--sd-bg-0'];
      this.unknown.set(false);
      this.contrast.set({
        text: d.contrastRatio(t['--sd-text'], bg),
        muted: d.contrastRatio(t['--sd-text-muted'] ?? t['--sd-text'], bg),
        link: d.contrastRatio(t['--sd-accent-soft'], bg),
      });
      this.tokens.set(t);
    } catch {
      if (mine !== this.seq) return;
      this.failed.set(true);
      this.tokens.set(null);
      this.contrast.set(null);
    }
  }

  /** Sets each token and its --hug-* twin on the frame, taking the previous theme's off first. */
  private paint(tokens: Record<string, string> | null, el: HTMLElement | null): void {
    if (!el) return;
    for (const name of this.applied) el.style.removeProperty(name);
    this.applied = [];
    if (!tokens) return;
    for (const [name, value] of Object.entries(tokens)) {
      el.style.setProperty(name, value);
      this.applied.push(name);
      if (name.startsWith('--sd-')) {
        const twin = '--hug-' + name.slice('--sd-'.length);
        if (!(twin in tokens)) { el.style.setProperty(twin, value); this.applied.push(twin); }
      }
    }
  }

  ratio(n: number): string {
    return `${(Math.floor(n * 10) / 10).toFixed(1)}:1`;
  }
}
