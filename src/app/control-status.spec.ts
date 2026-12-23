import { LANE_META, STATE_META, attentionSentence, countStates, laneOf, stateOf } from './control-status';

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
