import { ArgoApp } from './bff.service';

/**
 * The node and services control tab's vocabulary (hugmesh-generator#1626): which lane is
 * running, and what state a unit is in. Pure, so the colours, icons and words are one decision
 * made in one place and tested, never re-derived in a template.
 */

export type Lane = 'cluster' | 'compose' | 'device' | 'unknown';

export interface LaneInfo {
  lane: string;
  source: string;
  runtime: string;
  controller: string;
  controls: string[];
}

export interface LaneMeta {
  readonly label: string;
  /** A glyph; always shown WITH the label, never instead of it. */
  readonly icon: string;
  readonly blurb: string;
}

export const LANE_META: Readonly<Record<Lane, LaneMeta>> = {
  cluster: { label: 'Cluster', icon: '⎈', blurb: 'Kubernetes with GitOps' },
  compose: { label: 'Docker', icon: '▣', blurb: 'Containers started by compose' },
  device: { label: 'Device node', icon: '◧', blurb: 'A node image with no cluster' },
  unknown: { label: 'Unknown lane', icon: '?', blurb: 'The lane could not be read' },
};

/** A lane name from the server, narrowed; anything unexpected is "unknown", never a guess. */
export function laneOf(info: LaneInfo | null): Lane {
  const l = info?.lane;
  return l === 'cluster' || l === 'compose' || l === 'device' ? l : 'unknown';
}

export type UnitState = 'healthy' | 'progressing' | 'degraded' | 'outofsync' | 'unknown';

export interface StateMeta {
  readonly label: string;
  readonly icon: string;
  /** Needs an admin's eyes. */
  readonly attention: boolean;
}

/** Every state has an icon AND a word, so colour is never the only signal. */
export const STATE_META: Readonly<Record<UnitState, StateMeta>> = {
  healthy: { label: 'Healthy', icon: '✓', attention: false },
  progressing: { label: 'Starting', icon: '↻', attention: false },
  degraded: { label: 'Degraded', icon: '✕', attention: true },
  outofsync: { label: 'Out of sync', icon: '△', attention: true },
  unknown: { label: 'Unknown', icon: '?', attention: false },
};

/** The one state a card shows. Worst first: a degraded app that is also out of sync is degraded. */
export function stateOf(app: Pick<ArgoApp, 'syncStatus' | 'health'>): UnitState {
  const health = (app.health || '').toLowerCase();
  const sync = (app.syncStatus || '').toLowerCase();
  if (health === 'degraded' || health === 'missing') return 'degraded';
  if (sync === 'outofsync') return 'outofsync';
  if (health === 'progressing') return 'progressing';
  if (health === 'healthy' && sync === 'synced') return 'healthy';
  if (health === 'healthy') return 'healthy';
  return 'unknown';
}

export interface Counts {
  readonly total: number;
  readonly byState: Readonly<Record<UnitState, number>>;
  /** Degraded plus out of sync. */
  readonly attention: number;
}

export function countStates(apps: readonly Pick<ArgoApp, 'syncStatus' | 'health'>[]): Counts {
  const byState: Record<UnitState, number> = { healthy: 0, progressing: 0, degraded: 0, outofsync: 0, unknown: 0 };
  for (const a of apps) byState[stateOf(a)]++;
  return { total: apps.length, byState, attention: byState.degraded + byState.outofsync };
}

/** The one sentence the attention strip and its screen-reader live region say. */
export function attentionSentence(c: Counts): string {
  if (c.total === 0) return 'No units to show.';
  if (c.attention === 0) return c.byState.progressing > 0 ? `All fine; ${c.byState.progressing} starting.` : 'All healthy.';
  const parts: string[] = [];
  if (c.byState.degraded) parts.push(`${c.byState.degraded} degraded`);
  if (c.byState.outofsync) parts.push(`${c.byState.outofsync} out of sync`);
  return `Needs attention: ${parts.join(', ')}.`;
}

// ── notifications (hugmesh-generator#1626) ──

export type AlertKind = 'degraded' | 'outofsync' | 'recovered';

export interface Alert {
  /** One alert per unit and kind, so a flapping unit does not stack the list. */
  readonly key: string;
  readonly name: string;
  readonly kind: AlertKind;
}

export const ALERT_WORDS: Readonly<Record<AlertKind, { icon: string; text: string }>> = {
  degraded: { icon: '✕', text: 'is degraded' },
  outofsync: { icon: '△', text: 'is out of sync' },
  recovered: { icon: '✓', text: 'is healthy again' },
};

export const alertKey = (name: string, kind: AlertKind): string => `${name}:${kind}`;

/**
 * What changed since the last look. `prev` is null on the FIRST look: that is a baseline, not news (the
 * attention strip already shows what is wrong right now), so nothing is raised. After that, a unit
 * that newly needs attention raises one alert, and a unit that stops needing it raises one "healthy
 * again", clearing its old alerts. A unit that stays as it was raises nothing, which is the de-duplication.
 */
export function diffAlerts(
  prev: ReadonlyMap<string, UnitState> | null,
  apps: readonly (Pick<ArgoApp, 'name' | 'syncStatus' | 'health'>)[],
): { next: Map<string, UnitState>; raised: Alert[]; cleared: string[] } {
  const next = new Map<string, UnitState>();
  for (const a of apps) next.set(a.name, stateOf(a));
  const raised: Alert[] = [];
  const cleared: string[] = [];
  if (prev === null) return { next, raised, cleared };
  for (const [name, state] of next) {
    const before = prev.get(name);
    if (before === state) continue;
    const needs = STATE_META[state].attention;
    const neededBefore = before !== undefined && STATE_META[before].attention;
    if (needs && (state === 'degraded' || state === 'outofsync')) {
      cleared.push(alertKey(name, 'degraded'), alertKey(name, 'outofsync'), alertKey(name, 'recovered'));
      raised.push({ key: alertKey(name, state), name, kind: state });
    } else if (neededBefore) {
      cleared.push(alertKey(name, 'degraded'), alertKey(name, 'outofsync'), alertKey(name, 'recovered'));
      raised.push({ key: alertKey(name, 'recovered'), name, kind: 'recovered' });
    }
  }
  for (const name of prev.keys()) {
    if (!next.has(name)) cleared.push(alertKey(name, 'degraded'), alertKey(name, 'outofsync'), alertKey(name, 'recovered'));
  }
  return { next, raised, cleared };
}

/** Apply a diff to the visible list: drop what it clears, add what it raises, newest first. */
export function applyAlerts(list: readonly Alert[], d: { raised: readonly Alert[]; cleared: readonly string[] }): Alert[] {
  const gone = new Set(d.cleared);
  const keep = list.filter((a) => !gone.has(a.key));
  return [...d.raised, ...keep].filter((a, i, all) => all.findIndex((b) => b.key === a.key) === i);
}
