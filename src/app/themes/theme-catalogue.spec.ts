import { THEME_PRESETS, THEME_RAMPS } from './theme-catalogue';
import { EFFECTS, RAMPS } from './domain-themes.service';
import DATA from './derive/theme-data.json';

/** The preview's copy of the generator's derivation data (export-theme-golden.py data). */
const data = DATA as unknown as {
  modes: string[];
  presets: { id: string; label: string; effect: string; font: string }[];
};

/** The vendored generator catalogue: what the web editor offers. */
describe('vendored theme catalogue', () => {
  it('offers the full generated catalogue, ids shaped as the BFF accepts', () => {
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(892);
    for (const p of THEME_PRESETS) expect(p.id).toMatch(/^[a-z0-9][a-z0-9-]*$/);
    expect(new Set(THEME_PRESETS.map((p) => p.id)).size).toBe(THEME_PRESETS.length);
  });

  it('lists exactly the themes the derivation data has, in the same order (#1583)', () => {
    // Both files are exported by the generator from the same Studio catalogue. The policy page lists
    // THEME_PRESETS and the preview derives from theme-data.json, so a stale copy of either one hides
    // themes members can pick (it once showed 380 of 892). Re-export both together.
    const ours = THEME_PRESETS.map((p) => p.id);
    const theirs = data.presets.map((p) => p.id);
    expect(ours.length).withContext('re-run export-theme-catalogue.py').toBe(theirs.length);
    expect(ours.filter((id) => !theirs.includes(id)).slice(0, 10)).withContext('only in the catalogue').toEqual([]);
    expect(theirs.filter((id) => !ours.includes(id)).slice(0, 10)).withContext('only in theme-data.json').toEqual([]);
    expect(ours).toEqual(theirs);
    const byId = new Map(data.presets.map((p) => [p.id, p] as const));
    const differ = THEME_PRESETS.filter((p) => {
      const d = byId.get(p.id)!;
      return d.label !== p.label || d.effect !== p.effect || d.font !== p.font;
    }).map((p) => p.id);
    expect(differ.slice(0, 10)).withContext('label, effect or font differ').toEqual([]);
    expect([...THEME_RAMPS] as string[]).toEqual(data.modes);
  });

  it('includes WebGL backgrounds, high-contrast presets and presets with fonts', () => {
    const effects = new Set(THEME_PRESETS.map((p) => p.effect));
    const offered = new Set<string>(EFFECTS.map((e) => e.id));
    for (const e of effects) expect(offered.has(e)).withContext(`the editor offers ${e}`).toBeTrue();
    for (const e of ['vanta-fog', 'vanta-waves', 'vanta-net', 'vanta-globe']) expect(effects.has(e)).toBeTrue();
    expect(THEME_PRESETS.filter((p) => p.group === 'High contrast').length).toBeGreaterThanOrEqual(20);
    expect(THEME_PRESETS.filter((p) => p.font).length).toBeGreaterThan(100);
  });

  it('the editor offers the high-contrast ramps', () => {
    const ramps = [...RAMPS] as string[];
    expect(ramps).toEqual([...THEME_RAMPS] as string[]);
    expect(ramps).toContain('contrast-dark');
    expect(ramps).toContain('contrast-light');
  });
});
