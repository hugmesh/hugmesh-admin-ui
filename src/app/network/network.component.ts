import { Component, NgZone, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  BffService,
  NetworkLink,
  NetworkOnion,
  NetworkOverview,
  NetworkPeer,
  NetworkPending,
  NetworkState,
  NetworkTor,
  NetworkTorClient,
  NetworkTunnel,
  NetworkVpn,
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
 * again every 30 seconds until Pause is pressed, and each table downloads as CSV. The existing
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

  readonly overview = signal<NetworkOverview | null>(null);
  readonly vpn = signal<NetworkVpn | null>(null);
  readonly tor = signal<NetworkTor | null>(null);
  readonly local = signal<NetworkPending | null>(null);
  readonly pipes = signal<NetworkPending | null>(null);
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
      const [overview, vpn, tor, local, pipes] = await Promise.all([
        this.bff.networkView('overview'),
        this.bff.networkView('vpn'),
        this.bff.networkView('tor'),
        this.bff.networkView('local'),
        this.bff.networkView('pipes'),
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
      'rx_bytes', 'tx_bytes', 'reported_at'],
    tunnels.map((t) => [t.hostname, t.domain, t.state, t.label, t.outcome, t.interfaceName, t.lastHandshakeAt,
      t.rxBytes, t.txBytes, t.reportedAt]));
  }

  onionsCsv(onions: NetworkOnion[]): string {
    return toCsv(['node', 'domain', 'onion', 'state', 'label', 'checked_at'],
      onions.map((o) => [o.hostname, o.primary ? '(mesh)' : o.domain, o.onion, o.state, o.label, o.checkedAt]));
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
