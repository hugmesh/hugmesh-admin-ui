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
