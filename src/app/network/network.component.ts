import { Component, NgZone, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  BffService,
  NetworkHistory,
  NetworkLink,
  NetworkLocal,
  NetworkNodeLinks,
  NetworkOnion,
  NetworkOverview,
  NetworkPeer,
  NetworkPipe,
  NetworkPipes,
  NetworkState,
  NetworkTor,
  NetworkTorClient,
  NetworkTunnel,
  NetworkVpn,
  NetworkWindow,
} from '../bff.service';
import { SessionService } from '../session.service';

/** How often the page reads the BFF again while it is not paused. */
export const NETWORK_REFRESH_MS = 30_000;

/** The words beside each state's marker: colour is never the only signal. */
export const NETWORK_STATE_WORDS: Record<NetworkState, string> = {
  up: 'Up',
  degraded: 'Needs a look',
  down: 'Down',
  'not-connected': 'Not connected',
};

/** The marker drawn beside the words (aria-hidden: the words carry the state). */
export const NETWORK_STATE_MARK: Record<NetworkState, string> = {
  up: '●',
  degraded: '◐',
  down: '✕',
  'not-connected': '○',
};

export const NETWORK_KIND_WORDS: Record<NetworkLink['kind'], string> = {
  local: 'Local',
  vpn: 'VPN',
  tor: 'Tor',
  pipes: 'Service pipes',
};

/** The time windows the BFF keeps history for, in the order the picker shows them. */
export const NETWORK_WINDOWS: NetworkWindow[] = ['5m', '1h', '24h'];

export const NETWORK_WINDOW_WORDS: Record<NetworkWindow, string> = {
  '5m': 'Last 5 minutes',
  '1h': 'Last hour',
  '24h': 'Last 24 hours',
};

/** A byte rate in words (B/s, KiB/s, …), or a dash when the history does not say. */
export function formatRate(bytesPerSec: number | null | undefined): string {
  if (bytesPerSec === null || bytesPerSec === undefined) return '—';
  const units = ['B/s', 'KiB/s', 'MiB/s', 'GiB/s'];
  let v = bytesPerSec;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return i === 0 ? `${Math.round(v)} B/s` : `${v.toFixed(1)} ${units[i]}`;
}

/** A share of 0..1 as a whole percent, or a dash; never rounded up to 100 unless it is 100. */
export function formatShare(share: number | null | undefined): string {
  if (share === null || share === undefined) return '—';
  const pct = share * 100;
  const shown = pct >= 99.5 && pct < 100 ? Math.floor(pct) : Math.round(pct);
  return `${shown}%`;
}

/** A duration in milliseconds, one decimal under 10 ms, or a dash. */
export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  return ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
}

/** Requests per second in words, or a dash. */
export function formatPerSec(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return n < 10 ? `${n.toFixed(2)}/s` : `${Math.round(n)}/s`;
}

/** The share of a window's reports that were up, with how many reports it rests on. */
export function upInWindow(h: NetworkHistory | null | undefined): string {
  if (!h || !h.samples) return 'No history yet';
  if (h.upShare === null || h.upShare === undefined) return `${h.samples} report(s), state not said`;
  return `${formatShare(h.upShare)} of ${h.samples} report(s)`;
}

/** The four views below the health strip. */
export type NetworkTab = 'local' | 'vpn' | 'tor' | 'pipes';

/** A CSV cell: quoted when it holds a comma, quote or line break; a leading = + - @ is defused. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One CSV document: a header row and one row per item, CRLF line ends. */
export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Bytes in words (KiB / MiB / GiB), or a dash when the node did not say. */
export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return i === 0 ? `${v} B` : `${v.toFixed(1)} ${units[i]}`;
}

/**
 * The Network page (hugmesh-generator#1575): a health strip with the four link types (Local,
 * VPN, Tor, Service pipes) and one view per type, read from admin-bff's read-only
 * `/bff/admin/network/*`. The BFF scopes everything: a domain admin sees only their own
 * domain's nodes and onions, a superadmin every node.
 *
 * Honest states: a source that did not answer says "Not connected" and why, never an empty
 * table or an old number; every state is written in words next to its marker. The page reads
 * again every 30 seconds until Pause is pressed, and each table downloads as CSV. A time window
 * (5 minutes, 1 hour, 24 hours) sets what the rates, shares up, new errors and round trips
 * cover; a figure the BFF's history cannot give yet shows a dash, never a zero. The existing
 * Egress VPN and Tor addresses pages keep the actions (import, assign, new address); this page
 * only shows state.
 */
@Component({
  selector: 'hug-network',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './network.component.html',
  styleUrl: './network.component.scss',
})
export class NetworkComponent implements OnInit, OnDestroy {
  private readonly bff = inject(BffService);
  private readonly session = inject(SessionService, { optional: true });
  private readonly zone = inject(NgZone);

  readonly stateWords = NETWORK_STATE_WORDS;
  readonly stateMark = NETWORK_STATE_MARK;
  readonly kindWords = NETWORK_KIND_WORDS;
  readonly formatBytes = formatBytes;
  readonly formatRate = formatRate;
  readonly formatShare = formatShare;
  readonly formatMs = formatMs;
  readonly formatPerSec = formatPerSec;
  readonly upInWindow = upInWindow;
  readonly windows = NETWORK_WINDOWS;
  readonly windowWords = NETWORK_WINDOW_WORDS;

  readonly overview = signal<NetworkOverview | null>(null);
  readonly vpn = signal<NetworkVpn | null>(null);
  readonly tor = signal<NetworkTor | null>(null);
  readonly local = signal<NetworkLocal | null>(null);
  readonly pipes = signal<NetworkPipes | null>(null);
  /** The time window the VPN, Tor, Local and Service pipes figures cover. */
  readonly window = signal<NetworkWindow>('1h');
  readonly loadError = signal('');
  readonly loading = signal(false);
  readonly paused = signal(false);
  readonly tab = signal<NetworkTab>('vpn');
  readonly lastRead = signal<string | null>(null);

  readonly tabs: NetworkTab[] = ['vpn', 'tor', 'local', 'pipes'];

  /** The strip's link for a tab, so each tab shows its state in words too. */
  readonly linkFor = computed(() => {
    const out: Partial<Record<NetworkTab, NetworkLink>> = {};
    for (const l of this.overview()?.links ?? []) out[l.kind] = l;
    return out;
  });

  private timer: ReturnType<typeof setInterval> | null = null;

  isSuperadmin(): boolean {
    return !!this.session?.isSuperadmin();
  }

  async ngOnInit(): Promise<void> {
    await this.refresh();
    this.startTimer();
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  /** Read every view once. A view that fails keeps the page; the error is shown above it. */
  async refresh(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    try {
      const w = this.window();
      const [overview, vpn, tor, local, pipes] = await Promise.all([
        this.bff.networkView('overview'),
        this.bff.networkView('vpn', w),
        this.bff.networkView('tor', w),
        this.bff.networkView('local', w),
        this.bff.networkView('pipes', w),
      ]);
      this.overview.set(overview);
      this.vpn.set(vpn);
      this.tor.set(tor);
      this.local.set(local);
      this.pipes.set(pipes);
      this.lastRead.set(overview.checkedAt);
      this.loadError.set('');
    } catch (e) {
      // Never leave an old number looking current: clear the views and say why.
      this.overview.set(null);
      this.vpn.set(null);
      this.tor.set(null);
      this.local.set(null);
      this.pipes.set(null);
      this.loadError.set(`Could not read the network state: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.loading.set(false);
    }
  }

  togglePause(): void {
    if (this.paused()) {
      this.paused.set(false);
      void this.refresh();
      this.startTimer();
    } else {
      this.paused.set(true);
      this.stopTimer();
    }
  }

  /** Choose a time window and read every view again for it. */
  setWindow(w: NetworkWindow): void {
    if (this.window() === w) return;
    this.window.set(w);
    void this.refresh();
  }

  select(t: NetworkTab): void {
    this.tab.set(t);
  }

  /** Arrow keys move between tabs (the ARIA tabs pattern); Home and End jump to the ends. */
  onTabKey(event: KeyboardEvent, t: NetworkTab): void {
    const i = this.tabs.indexOf(t);
    let next = -1;
    if (event.key === 'ArrowRight') next = (i + 1) % this.tabs.length;
    else if (event.key === 'ArrowLeft') next = (i - 1 + this.tabs.length) % this.tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    this.tab.set(this.tabs[next]);
    const el = (event.currentTarget as HTMLElement | null)?.parentElement?.querySelector<HTMLElement>(
      `[data-tab="${this.tabs[next]}"]`);
    el?.focus();
  }

  tabLabel(t: NetworkTab): string {
    return this.kindWords[t];
  }

  // ── CSV ────────────────────────────────────────────────────────────────────

  peersCsv(peers: NetworkPeer[]): string {
    return toCsv(['hostname', 'domain', 'registered', 'online', 'last_seen', 'key_expiry', 'addresses'],
      peers.map((p) => [p.hostname, p.domain, p.registered, p.online, p.lastSeen, p.expiry, p.addresses.join(' ')]));
  }

  tunnelsCsv(tunnels: NetworkTunnel[]): string {
    return toCsv(['hostname', 'domain', 'state', 'label', 'agent_outcome', 'interface', 'last_handshake',
      'rx_bytes', 'tx_bytes', 'reported_at', 'window', 'window_reports', 'window_up_share',
      'window_rx_bytes_per_sec', 'window_tx_bytes_per_sec'],
    tunnels.map((t) => [t.hostname, t.domain, t.state, t.label, t.outcome, t.interfaceName, t.lastHandshakeAt,
      t.rxBytes, t.txBytes, t.reportedAt, t.history?.window, t.history?.samples, t.history?.upShare,
      t.history?.rxBytesPerSec, t.history?.txBytesPerSec]));
  }

  onionsCsv(onions: NetworkOnion[]): string {
    return toCsv(['node', 'domain', 'onion', 'state', 'label', 'checked_at', 'window', 'window_checks',
      'window_reachable_share'],
    onions.map((o) => [o.hostname, o.primary ? '(mesh)' : o.domain, o.onion, o.state, o.label, o.checkedAt,
      o.history?.window, o.history?.samples, o.history?.upShare]));
  }

  linksCsv(nodes: NetworkNodeLinks[]): string {
    const rows: unknown[][] = [];
    for (const n of nodes) {
      for (const l of n.links) {
        rows.push([n.hostname, n.domain, l.name, l.state, l.label, l.operState, l.addresses.join(' '), l.speedMbps,
          l.rxBytes, l.txBytes, l.rxErrors, l.txErrors, l.history?.window, l.history?.samples, l.history?.upShare,
          l.history?.rxBytesPerSec, l.history?.txBytesPerSec, l.history?.errors, n.reportedAt]);
      }
    }
    return toCsv(['node', 'domain', 'interface', 'state', 'label', 'operstate', 'addresses', 'speed_mbps',
      'rx_bytes', 'tx_bytes', 'rx_errors', 'tx_errors', 'window', 'window_reports', 'window_up_share',
      'window_rx_bytes_per_sec', 'window_tx_bytes_per_sec', 'window_new_errors', 'reported_at'], rows);
  }

  probesCsv(nodes: NetworkNodeLinks[]): string {
    const rows: unknown[][] = [];
    for (const n of nodes) {
      for (const p of n.probes) {
        rows.push([n.hostname, n.domain, p.target, p.kind, p.peerHostname, p.state, p.label, p.sent, p.received,
          p.lossPct, p.rttMs, p.history?.window, p.history?.samples, p.history?.upShare, p.history?.rttMs,
          p.history?.lossPct, n.reportedAt]);
      }
    }
    return toCsv(['node', 'domain', 'target', 'kind', 'target_node', 'state', 'label', 'sent', 'received',
      'loss_pct', 'rtt_ms', 'window', 'window_probes', 'window_answered_share', 'window_rtt_ms',
      'window_loss_pct', 'reported_at'], rows);
  }

  pipesCsv(pipes: NetworkPipe[], window: string | undefined): string {
    return toCsv(['service', 'from', 'to', 'state', 'label', 'window', 'requests_per_sec', 'error_ratio',
      'mean_latency_ms'],
    pipes.map((p) => [p.id, p.from, p.to, p.state, p.label, window, p.requestsPerSec, p.errorRatio,
      p.meanLatencyMs]));
  }

  /** Words for what a probe target is. */
  probeKindWords(p: { kind?: string | null; peerHostname?: string | null }): string {
    const kind = p.kind === 'gateway' ? 'Gateway' : p.kind === 'server' ? 'Admin service host'
      : p.kind === 'operator' ? 'Listed address' : 'Target';
    return p.peerHostname ? `${kind} (node ${p.peerHostname})` : kind;
  }

  clientsCsv(clients: NetworkTorClient[]): string {
    return toCsv(['node', 'socks_up', 'checked_at', 'reported_at'],
      clients.map((c) => [c.hostname, c.socksUp, c.checkedAt, c.reportedAt]));
  }

  /** Save a CSV through a temporary link (nothing leaves the browser). */
  download(name: string, csv: string): void {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  private startTimer(): void {
    this.stopTimer();
    if (this.paused()) return;
    // Outside Angular's zone: a repeating timer inside it would keep the app from ever
    // being stable. The signals the refresh sets still redraw the page.
    this.zone.runOutsideAngular(() => {
      this.timer = setInterval(() => void this.refresh(), NETWORK_REFRESH_MS);
    });
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
