/**
 * The theme palette derivation, in the browser (hugmesh-generator#1583).
 *
 * A member's chosen theme is derived here instead of being served as a stylesheet. The maths has ONE
 * source of truth: the Studio (studio/hugmesh_studio/core/theme.py and theme_presets.compose_tokens).
 * This is a faithful second implementation, held to it by theme-derive.spec.ts, which compares a
 * digest of every token map for every preset and ramp against the Studio's own output
 * (theme-golden.json, exported by scripts/tooling/export-theme-golden.py). Do not "improve" the maths
 * here: change the Studio, re-export, then change this to match.
 *
 * This directory is a COPY of hugmesh-host-shell src/app/background/theme-derive.ts, theme-data.json,
 * theme-golden.json and theme-derive.spec.ts, kept byte-identical apart from this note, for the admin
 * theme page's preview. Re-vendor all four from the host shell whenever it changes (the generator's
 * docs/LOGIN-THEME.md says when); the parity spec here fails until they match the Studio again.
 *
 * Three Python behaviours are reproduced on purpose, because JavaScript differs and a one-unit colour
 * difference is a failed parity check:
 *   - round() is half-to-even (pyRound), not half-up;
 *   - % takes the sign of the divisor (pyMod), not the dividend;
 *   - "{:.4g}" prints four significant digits without trailing zeros (g4).
 */
import DATA from './theme-data.json';

export interface PresetRow {
  readonly id: string;
  readonly label: string;
  readonly primary: string;
  readonly secondary: string;
  readonly stripes: readonly string[];
  readonly effect: string;
  readonly font: string;
}
export interface ThemeData {
  readonly modes: readonly string[];
  readonly ramps: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly presets: readonly PresetRow[];
}
export type Tokens = Record<string, string>;

const SHELL_BG = '#0a0a12';
const DEFAULT_SECONDARY = '#7c4dff';
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const MAX_PALETTE = 8;
const PALETTE_FG_MIN = 3.0;
const PANE_MAX_ALPHA = 0.22;
const WARNING_BASE = '#ffb74d';
const CODE_BASE = '#ff8ac4';
const FIELD_EDGE_TARGET = 4.5;
const FIELD_EDGE_HOVER_TARGET = 7.0;

// ── Python semantics ──
export function pyRound(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}
const pyMod = (a: number, n: number): number => ((a % n) + n) % n;
/** Python's "{:.4g}" for the 0..100 range the stripe stops use. */
export function g4(x: number): string {
  return String(Number(x.toPrecision(4)));
}

type Rgb = readonly [number, number, number];

function parse(hex: string): Rgb {
  const h = hex.trim();
  if (!HEX_RE.test(h)) throw new Error(`not an #RRGGBB hex colour: ${hex}`);
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function fmt(rgb: readonly [number, number, number]): string {
  return '#' + rgb.map((c) => Math.max(0, Math.min(255, pyRound(c))).toString(16).padStart(2, '0')).join('');
}
const rgbTriple = (hex: string): string => parse(hex).join(',');

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rf = r / 255, gf = g / 255, bf = b / 255;
  const mx = Math.max(rf, gf, bf), mn = Math.min(rf, gf, bf);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (mx === rf) h = pyMod((gf - bf) / d, 6);
  else if (mx === gf) h = (bf - rf) / d + 2;
  else h = (rf - gf) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = pyMod(h, 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r: number, g: number, b: number;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function relLuminance(r: number, g: number, b: number): number {
  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export function contrastRatio(fg: string, bg: string): number {
  const l1 = relLuminance(...parse(fg));
  const l2 = relLuminance(...parse(bg));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const lightness = (hex: string): number => rgbToHsl(...parse(hex))[2];
function moveL(hex: string, newL: number): string {
  const [h, s] = rgbToHsl(...parse(hex));
  return fmt(hslToRgb(h, s, Math.max(0, Math.min(1, newL))));
}
const bright = (hex: string): string => { const l = lightness(hex); return moveL(hex, l + 0.4 * (1 - l)); };
const dim = (hex: string): string => { const l = lightness(hex); return moveL(hex, l - 0.2 * l); };

export function onColor(accent: string): string {
  return contrastRatio('#000000', accent) >= contrastRatio('#ffffff', accent) ? '#000000' : '#ffffff';
}

export function softForText(accent: string, bg: string = SHELL_BG, target = 4.5): string {
  const [r0, g0, b0] = parse(accent);
  for (let i = 0; i <= 256; i++) {
    const t = i / 256;
    const cand = fmt([r0 + (255 - r0) * t, g0 + (255 - g0) * t, b0 + (255 - b0) * t]);
    if (contrastRatio(cand, bg) >= target) return cand;
  }
  return '#ffffff';
}

export function isLight(bg: string): boolean {
  return contrastRatio('#000000', bg) > contrastRatio('#ffffff', bg);
}

function toward(color: string, pole: string, surfaces: readonly string[], target: number): string {
  const [r0, g0, b0] = parse(color);
  const [r1, g1, b1] = parse(pole);
  for (let i = 0; i <= 256; i++) {
    const t = i / 256;
    const cand = fmt([r0 + (r1 - r0) * t, g0 + (g1 - g0) * t, b0 + (b1 - b0) * t]);
    if (surfaces.every((s) => contrastRatio(cand, s) >= target)) return cand;
  }
  return pole;
}

function textOn(base: string, surfaces: readonly string[], target = 4.5): string {
  const pole = isLight(surfaces[0]) ? '#000000' : '#ffffff';
  return toward(base, pole, surfaces, target);
}

/** The Studio's _NEUTRALS, with the -rgb twins its module adds for every hex entry. */
const NEUTRALS: Tokens = (() => {
  const n: Tokens = {
    '--sd-bg-0': '#0a0a12', '--sd-bg-1': '#12121e', '--sd-bg-2': '#1a1a2e', '--sd-border': '#1e1e32',
    '--sd-text': '#e8e8f0', '--sd-text-muted': '#a8acc4', '--sd-success': '#4caf50', '--sd-error': '#ff6b6b',
    '--sd-black': '#0a0a0a', '--sd-charcoal': '#111111', '--sd-surface': '#1c1c1c', '--sd-mid': '#3a3a3a',
    '--sd-muted': '#777777', '--sd-light': '#bbbbbb', '--sd-offwhite': '#e8e8e8',
    '--sd-charcoal-rgb': '17,17,17', '--sd-surface-rgb': '28,28,28', '--sd-mid-rgb': '58,58,58',
  };
  for (const [name, value] of Object.entries({ ...n })) {
    if (HEX_RE.test(value) && !((name + '-rgb') in n)) n[name + '-rgb'] = rgbTriple(value);
  }
  return n;
})();

function stateTokens(tokens: Tokens): Tokens {
  const bg0 = tokens['--sd-bg-0'] ?? SHELL_BG;
  const bg1 = tokens['--sd-bg-1'] ?? NEUTRALS['--sd-bg-1'];
  const text = tokens['--sd-text'] ?? NEUTRALS['--sd-text'];
  const surfaces = [bg0, bg1];
  const edge = toward(bg1, text, surfaces, FIELD_EDGE_TARGET);
  const out: Tokens = {
    '--sd-field-border': edge,
    '--sd-field-border-hover': toward(edge, text, surfaces, FIELD_EDGE_HOVER_TARGET),
    '--sd-warning': textOn(WARNING_BASE, surfaces),
    '--sd-code': textOn(CODE_BASE, surfaces),
    '--sd-color-scheme': isLight(bg0) ? 'light' : 'dark',
  };
  if ('--sd-accent-soft' in tokens) out['--sd-accent-soft'] = textOn(tokens['--sd-accent-soft'], surfaces);
  for (const name of ['--sd-primary-soft', '--sd-secondary-soft']) {
    if (name in tokens) out[name] = textOn(tokens[name], surfaces);
  }
  for (const name of ['--sd-success', '--sd-error']) {
    if (name in tokens) out[name] = textOn(tokens[name], surfaces);
  }
  const final: Tokens = { ...tokens, ...out };
  for (const [name, value] of Object.entries(final)) {
    const twin = name + '-rgb';
    if (twin in final && typeof value === 'string' && HEX_RE.test(value)) out[twin] = rgbTriple(value);
  }
  return out;
}

function mix(fg: string, bg: string, alpha: number): string {
  const [fr, fg_, fb] = parse(fg);
  const [br, bg_, bb] = parse(bg);
  return fmt([br + (fr - br) * alpha, bg_ + (fg_ - bg_) * alpha, bb + (fb - bb) * alpha]);
}

function paneSurface(color: string, bg: string, text: string, target = 4.5, maxAlpha = PANE_MAX_ALPHA): string {
  const steps = 22;
  for (let i = steps; i >= 0; i--) {
    const cand = mix(color, bg, maxAlpha * (i / steps));
    if (contrastRatio(text, cand) >= target) return cand;
  }
  return bg;
}

function rankForReadability(colors: readonly string[], bg: string): string[] {
  const seen = new Set<string>();
  const uniq: string[] = [];
  for (const c of colors) {
    const key = c.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    parse(c);
    seen.add(key);
    uniq.push(c.trim());
  }
  return [...uniq].sort((x, y) => contrastRatio(y, bg) - contrastRatio(x, bg));
}

function linearGradient(stops: readonly string[], bg: string): string {
  if (stops.length === 0) return `linear-gradient(135deg, ${bg} 0%, ${bg} 100%)`;
  if (stops.length === 1) return `linear-gradient(135deg, ${stops[0]} 0%, ${bg} 100%)`;
  const span = stops.length - 1;
  const parts = stops.map((c, i) => `${c} ${pyRound((i * 100) / span)}%`);
  return `linear-gradient(135deg, ${parts.join(', ')})`;
}

function paletteTokens(colors: readonly string[], bg: string, text: string): Tokens {
  const ranked = rankForReadability(colors, bg).slice(0, MAX_PALETTE);
  const tokens: Tokens = {};
  if (ranked.length === 0) return tokens;
  ranked.forEach((color, idx) => {
    const i = idx + 1;
    tokens[`--sd-palette-${i}`] = color;
    tokens[`--sd-palette-${i}-on`] = onColor(color);
    tokens[`--sd-palette-${i}-soft`] = softForText(color, bg);
    tokens[`--sd-palette-${i}-rgb`] = rgbTriple(color);
    tokens[`--sd-pane-${i}-bg`] = paneSurface(color, bg, text);
    tokens[`--sd-pane-${i}-border`] = mix(color, bg, 0.42);
  });
  tokens['--sd-palette-count'] = String(ranked.length);
  const decorative = ranked.filter((c) => contrastRatio(c, bg) < PALETTE_FG_MIN);
  const wash = decorative.length ? decorative : ranked;
  tokens['--sd-bg-gradient'] = linearGradient(wash.map((c) => mix(c, bg, 0.3)), bg);
  tokens['--sd-bg-gradient-soft'] = linearGradient(wash.map((c) => mix(c, bg, 0.12)), bg);
  return tokens;
}

function brandTokens(prefix: string, hex: string): Tokens {
  return {
    [`--sd-${prefix}`]: hex,
    [`--sd-${prefix}-bright`]: bright(hex),
    [`--sd-${prefix}-dim`]: dim(hex),
    [`--sd-${prefix}-soft`]: softForText(hex),
    [`--sd-${prefix}-on`]: onColor(hex),
    [`--sd-${prefix}-rgb`]: rgbTriple(hex),
  };
}

export function derive(primaryIn: string, secondaryIn = ''): Tokens {
  const primary = primaryIn.trim();
  const secondary = (secondaryIn || DEFAULT_SECONDARY).trim();
  parse(primary);
  parse(secondary);
  const tokens: Tokens = { ...NEUTRALS, ...brandTokens('primary', primary), ...brandTokens('secondary', secondary) };
  tokens['--sd-accent'] = secondary;
  tokens['--sd-accent-soft'] = softForText(secondary);
  tokens['--sd-accent-on'] = onColor(secondary);
  Object.assign(tokens, stateTokens(tokens));
  return tokens;
}

function softOnLight(accent: string, bg: string, target = 4.5): string {
  const [r0, g0, b0] = parse(accent);
  for (let i = 0; i <= 256; i++) {
    const t = i / 256;
    const cand = fmt([r0 * (1 - t), g0 * (1 - t), b0 * (1 - t)]);
    if (contrastRatio(cand, bg) >= target) return cand;
  }
  return '#000000';
}

function stripeGradient(stripes: readonly string[]): string {
  const n = stripes.length;
  const parts = stripes.map((c, i) => `${c} ${g4((i * 100) / n)}% ${g4(((i + 1) * 100) / n)}%`);
  return `linear-gradient(180deg, ${parts.join(', ')})`;
}

/** The full token map for a preset and ramp: the Studio's theme_presets.compose_tokens. */
export function composeTokens(presetId: string, mode = 'dark', data: ThemeData = DATA as ThemeData): Tokens {
  if (!data.modes.includes(mode)) throw new Error(`unknown ramp: ${mode}`);
  const p = data.presets.find((x) => x.id === presetId);
  if (!p) throw new Error(`unknown theme: ${presetId}`);
  const tokens = derive(p.primary, p.secondary);
  Object.assign(tokens, data.ramps[mode] ?? {});
  const lightRamp = isLight(tokens['--sd-bg-0']);
  tokens['--sd-accent-soft'] = lightRamp
    ? softOnLight(p.secondary, tokens['--sd-bg-0'])
    : softForText(p.secondary, tokens['--sd-bg-0']);
  Object.assign(tokens, stateTokens(tokens));
  if (p.stripes.length) {
    const bg = tokens['--sd-bg-0'];
    Object.assign(tokens, paletteTokens(p.stripes, bg, tokens['--sd-text']));
    if (lightRamp) {
      for (const key of Object.keys(tokens).filter((k) => k.startsWith('--sd-palette-') && k.endsWith('-soft'))) {
        tokens[key] = softOnLight(tokens[key.slice(0, -'-soft'.length)], bg);
      }
    }
    tokens['--sd-flag-stripes'] = stripeGradient(p.stripes);
    tokens['--sd-flag-name'] = `"${p.label}"`;
  }
  if (p.effect && p.effect !== 'gradient') tokens['--sd-bg-effect'] = p.effect;
  return tokens;
}

/** Is this a theme id the derivation knows? An unknown id degrades to the domain theme, never an error. */
export function isKnownTheme(id: string, data: ThemeData = DATA as ThemeData): boolean {
  return data.presets.some((p) => p.id === id);
}
