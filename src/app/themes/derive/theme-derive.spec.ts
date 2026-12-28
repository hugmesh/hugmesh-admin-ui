import GOLDEN from './theme-golden.json';
import DATA from './theme-data.json';
import { ThemeData, composeTokens, g4, isKnownTheme, pyRound } from './theme-derive';

const data = DATA as unknown as ThemeData;
const golden = GOLDEN as unknown as { digests: Record<string, string>; full: Record<string, Record<string, string>> };

/** Python's json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False), the exporter's canonical form. */
function canonical(tokens: Record<string, string>): string {
  const sorted: Record<string, string> = {};
  for (const k of Object.keys(tokens).sort()) sorted[k] = tokens[k];
  return JSON.stringify(sorted);
}
async function digest(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
}

describe('Python semantics the port depends on', () => {
  it('round is half-to-even, as Python, not half-up', () => {
    expect([0.5, 1.5, 2.5, 3.5, -0.5, -1.5, 2.4, 2.6].map(pyRound)).toEqual([0, 2, 2, 4, 0, -2, 2, 3]);
  });

  it('{:.4g} keeps four significant digits without trailing zeros', () => {
    expect([0, 100, 12.5, 16.666666, 33.33333, 14.285714, 7.142857, 50].map(g4))
      .toEqual(['0', '100', '12.5', '16.67', '33.33', '14.29', '7.143', '50']);
  });
});

describe('theme derivation parity with the Studio', () => {
  it('has the data it is tested against', () => {
    expect(data.presets.length).toBeGreaterThan(50);
    expect(Object.keys(golden.digests).length).toBe(data.presets.length * data.modes.length);
  });

  it('matches the Studio digest for EVERY preset and ramp', async () => {
    const wrong: string[] = [];
    for (const p of data.presets) {
      for (const mode of data.modes) {
        const key = `${p.id}/${mode}`;
        const got = await digest(canonical(composeTokens(p.id, mode, data)));
        if (got !== golden.digests[key]) wrong.push(key);
      }
    }
    expect(wrong.slice(0, 20)).withContext(`${wrong.length} of ${Object.keys(golden.digests).length} differ`).toEqual([]);
  }, 600_000);

  it('matches the Studio token by token for the diagnostic sample', () => {
    for (const [key, expected] of Object.entries(golden.full)) {
      const [id, mode] = key.split('/');
      const got = composeTokens(id, mode, data);
      const diff = Object.keys({ ...expected, ...got }).filter((k) => expected[k] !== got[k])
        .map((k) => `${k}: want ${expected[k]} got ${got[k]}`);
      expect(diff.slice(0, 5)).withContext(key).toEqual([]);
    }
  });
});

describe('theme ids', () => {
  it('knows its own and degrades on others', () => {
    expect(isKnownTheme(data.presets[0].id, data)).toBeTrue();
    expect(isKnownTheme('no-such-theme', data)).toBeFalse();
    expect(() => composeTokens('no-such-theme', 'dark', data)).toThrowError(/unknown theme/);
    expect(() => composeTokens(data.presets[0].id, 'no-such-ramp', data)).toThrowError(/unknown ramp/);
  });
});
