import { ALERT_WORDS, LANE_META, STATE_META, applyAlerts, attentionSentence, countStates, diffAlerts, laneOf, stateOf } from './control-status';

const app = (syncStatus: string, health: string) => ({ syncStatus, health });

describe('laneOf', () => {
  it('narrows a server lane and never guesses', () => {
    const base = { source: 'declared', runtime: 'x', controller: 'none', controls: [] };
    expect(laneOf({ ...base, lane: 'cluster' })).toBe('cluster');
    expect(laneOf({ ...base, lane: 'compose' })).toBe('compose');
    expect(laneOf({ ...base, lane: 'device' })).toBe('device');
    expect(laneOf({ ...base, lane: 'mainframe' })).toBe('unknown');
    expect(laneOf(null)).toBe('unknown');
  });

  it('every lane has a label and a glyph, so colour is never the only signal', () => {
    for (const m of Object.values(LANE_META)) {
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.icon.length).toBeGreaterThan(0);
    }
  });
});

describe('stateOf', () => {
  it('is worst-first', () => {
    expect(stateOf(app('OutOfSync', 'Degraded'))).toBe('degraded');
    expect(stateOf(app('Synced', 'Missing'))).toBe('degraded');
    expect(stateOf(app('OutOfSync', 'Healthy'))).toBe('outofsync');
    expect(stateOf(app('Synced', 'Progressing'))).toBe('progressing');
    expect(stateOf(app('Synced', 'Healthy'))).toBe('healthy');
    expect(stateOf(app('', ''))).toBe('unknown');
    expect(stateOf(app('Unknown', 'Suspended'))).toBe('unknown');
  });

  it('every state carries an icon and a word; only degraded and out of sync need attention', () => {
    for (const m of Object.values(STATE_META)) {
      expect(m.icon.length).toBeGreaterThan(0);
      expect(m.label.length).toBeGreaterThan(0);
    }
    const attention = Object.entries(STATE_META).filter(([, m]) => m.attention).map(([k]) => k);
    expect(attention.sort()).toEqual(['degraded', 'outofsync']);
  });
});

describe('countStates and attentionSentence', () => {
  it('counts each state and says what needs attention', () => {
    const c = countStates([app('Synced', 'Healthy'), app('OutOfSync', 'Healthy'), app('Synced', 'Degraded'), app('Synced', 'Degraded')]);
    expect(c.total).toBe(4);
    expect(c.byState.degraded).toBe(2);
    expect(c.attention).toBe(3);
    expect(attentionSentence(c)).toBe('Needs attention: 2 degraded, 1 out of sync.');
  });

  it('has quiet sentences for nothing, all healthy, and starting', () => {
    expect(attentionSentence(countStates([]))).toBe('No units to show.');
    expect(attentionSentence(countStates([app('Synced', 'Healthy')]))).toBe('All healthy.');
    expect(attentionSentence(countStates([app('Synced', 'Healthy'), app('Synced', 'Progressing')]))).toBe('All fine; 1 starting.');
  });
});

const unit = (name: string, syncStatus: string, health: string) => ({ name, syncStatus, health });

describe('diffAlerts', () => {
  it('treats the first look as a baseline: nothing is news yet', () => {
    const d = diffAlerts(null, [unit('games', 'Synced', 'Degraded')]);
    expect(d.raised).toEqual([]);
    expect(d.cleared).toEqual([]);
    expect(d.next.get('games')).toBe('degraded');
  });

  it('raises one alert when a unit newly needs attention', () => {
    const base = diffAlerts(null, [unit('games', 'Synced', 'Healthy')]).next;
    const d = diffAlerts(base, [unit('games', 'Synced', 'Degraded')]);
    expect(d.raised.map((a) => a.key)).toEqual(['games:degraded']);
  });

  it('raises nothing for a unit that stays as it was (the de-duplication)', () => {
    const base = diffAlerts(null, [unit('games', 'Synced', 'Degraded')]).next;
    expect(diffAlerts(base, [unit('games', 'Synced', 'Degraded')]).raised).toEqual([]);
  });

  it('says "healthy again" once when a unit recovers, and clears its old alerts', () => {
    const base = diffAlerts(null, [unit('games', 'Synced', 'Degraded')]).next;
    const d = diffAlerts(base, [unit('games', 'Synced', 'Healthy')]);
    expect(d.raised.map((a) => a.kind)).toEqual(['recovered']);
    expect(d.cleared).toContain('games:degraded');
  });

  it('degraded to out of sync swaps the alert instead of stacking two', () => {
    const base = diffAlerts(null, [unit('games', 'Synced', 'Degraded')]).next;
    const d = diffAlerts(base, [unit('games', 'OutOfSync', 'Healthy')]);
    const list = applyAlerts([{ key: 'games:degraded', name: 'games', kind: 'degraded' }], d);
    expect(list.map((a) => a.key)).toEqual(['games:outofsync']);
  });

  it('a unit that disappears clears its alerts without announcing anything', () => {
    const base = diffAlerts(null, [unit('games', 'Synced', 'Degraded')]).next;
    const d = diffAlerts(base, []);
    expect(d.raised).toEqual([]);
    expect(d.cleared).toContain('games:degraded');
  });

  it('a unit that is merely starting is not news either way', () => {
    const base = diffAlerts(null, [unit('games', 'Synced', 'Healthy')]).next;
    expect(diffAlerts(base, [unit('games', 'Synced', 'Progressing')]).raised).toEqual([]);
  });

  it('every alert kind has an icon and words', () => {
    for (const w of Object.values(ALERT_WORDS)) {
      expect(w.icon.length).toBeGreaterThan(0);
      expect(w.text.length).toBeGreaterThan(0);
    }
  });
});

describe('applyAlerts', () => {
  it('puts the newest first and never repeats a key', () => {
    const a = { key: 'a:degraded', name: 'a', kind: 'degraded' as const };
    const b = { key: 'b:degraded', name: 'b', kind: 'degraded' as const };
    expect(applyAlerts([a], { raised: [b], cleared: [] }).map((x) => x.name)).toEqual(['b', 'a']);
    expect(applyAlerts([a], { raised: [a], cleared: [] }).length).toBe(1);
  });
});
