import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  BffService, NetworkLocal, NetworkOverview, NetworkPipes, NetworkTor, NetworkViewMap, NetworkVpn,
} from '../bff.service';
import { SessionService } from '../session.service';
import {
  NETWORK_REFRESH_MS, NetworkComponent, csvCell, formatBytes, formatMs, formatRate, formatShare, toCsv, upInWindow,
} from './network.component';

const T = '2026-12-30T12:00:00Z';
const A = 'a'.repeat(56) + '.onion';
const B = 'b'.repeat(56) + '.onion';

const OVERVIEW: NetworkOverview = {
  checkedAt: T,
  links: [
    { kind: 'local', state: 'not-connected', label: 'Not connected: no probes yet', lastCheckedAt: null },
    { kind: 'vpn', state: 'down', label: '1 egress tunnel(s) down', lastCheckedAt: T },
    { kind: 'tor', state: 'up', label: 'All 2 onion(s) reachable', lastCheckedAt: T },
    { kind: 'pipes', state: 'not-connected', label: 'Not connected: no metrics', lastCheckedAt: null },
  ],
};

const VPN: NetworkVpn = {
  checkedAt: T,
  headscale: { connected: true, items: [
    { hostname: 'node-b', domain: 'brandb', registered: true, online: true, lastSeen: T, expiry: null, addresses: ['100.64.0.1'] },
  ] },
  tunnels: { connected: true, items: [
    { hostname: 'node-b', domain: 'brandb', state: 'down', label: 'Down: the tunnel is not up', outcome: 'failed',
      interfaceName: 'wg0', lastHandshakeAt: null, rxBytes: 2048, txBytes: null, reportedAt: T,
      history: { window: '1h', samples: 60, upShare: 0.75, rxBytesPerSec: 3072, txBytesPerSec: null } },
  ] },
};

const VPN_OFF: NetworkVpn = {
  checkedAt: T,
  headscale: { connected: false, reason: 'The mesh VPN server is not connected to the admin service.', items: [] },
  tunnels: { connected: false, reason: 'No node has reported an egress VPN tunnel.', items: [] },
};

const TOR: NetworkTor = {
  checkedAt: T,
  onions: { connected: true, items: [
    { hostname: 'node-b', domain: null, primary: true, onion: A, state: 'up', label: 'Reachable over Tor', checkedAt: T },
    { hostname: 'node-b', domain: 'brandb', primary: false, onion: B, state: 'up', label: 'Reachable over Tor', checkedAt: T },
  ] },
  clients: { connected: true, items: [{ hostname: 'node-b', socksUp: true, checkedAt: T, reportedAt: T }] },
};

const LOCAL_OFF: NetworkLocal = {
  checkedAt: T, window: '1h', nodes: { connected: false, reason: 'No node has reported its own links and probes yet.', items: [] },
};

const PIPES_OFF: NetworkPipes = {
  checkedAt: T, window: '1h', pipes: { connected: false,
    reason: 'Service pipe rates need the metrics query endpoint, which is not connected to the admin service yet.', items: [] },
};

const LOCAL: NetworkLocal = {
  checkedAt: T, window: '1h', nodes: { connected: true, items: [{
    hostname: 'node-b', domain: 'brandb', state: 'degraded', label: '1 item needs a look', checkedAt: T, reportedAt: T,
    links: [
      { name: 'eth0', operState: 'up', state: 'up', label: 'Up', addresses: ['192.168.1.20/24'], speedMbps: 1000,
        rxBytes: 1048576, txBytes: 512, rxErrors: 0, txErrors: 0,
        history: { window: '1h', samples: 58, upShare: 1, rxBytesPerSec: 2048, txBytesPerSec: 100, errors: 0 } },
    ],
    probes: [
      { target: '192.168.1.1', kind: 'gateway', peerHostname: null, state: 'up', label: 'Answered in 0.4 ms', sent: 3,
        received: 3, lossPct: 0, rttMs: 0.4, history: { window: '1h', samples: 58, upShare: 1, rttMs: 0.45, lossPct: 0 } },
      { target: '192.168.1.30', kind: 'operator', peerHostname: 'node-c', state: 'degraded', label: '33% of packets lost',
        sent: 3, received: 2, lossPct: 33.3, rttMs: 12, history: { window: '1h', samples: 2, upShare: 1, rttMs: 11.5, lossPct: 16.7 } },
    ],
  }] },
};

const PIPES: NetworkPipes = {
  checkedAt: T, window: '1h', pipes: { connected: true, items: [
    { id: 'hugmesh-user-bff-api', from: 'Gateway', to: 'Member service', state: 'up', label: 'Answering',
      requestsPerSec: 12.4, errorRatio: 0.002, meanLatencyMs: 42.2 },
    { id: 'hugmesh-wiki-bff-api', from: 'Gateway', to: 'Wiki service', state: 'degraded',
      label: 'No requests seen in the last hour', requestsPerSec: null, errorRatio: null, meanLatencyMs: null },
  ] },
};

describe('NetworkComponent (hugmesh-generator#1575)', () => {
  let fixture: ComponentFixture<NetworkComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const el = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  async function make(views: Partial<NetworkViewMap> | Error, superadmin = false) {
    bff = jasmine.createSpyObj<BffService>('BffService', ['networkView']);
    const all: NetworkViewMap = { overview: OVERVIEW, vpn: VPN, tor: TOR, local: LOCAL_OFF, pipes: PIPES_OFF,
      ...(views instanceof Error ? {} : views) };
    bff.networkView.and.callFake(((v: keyof NetworkViewMap) =>
      views instanceof Error ? Promise.reject(views) : Promise.resolve(all[v])) as never);
    await TestBed.configureTestingModule({
      imports: [NetworkComponent],
      providers: [
        provideRouter([]),
        { provide: BffService, useValue: bff },
        { provide: SessionService, useValue: { isSuperadmin: () => superadmin } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(NetworkComponent);
    fixture.detectChanges();
    await settle();
  }

  async function settle() {
    await new Promise((r) => setTimeout(r, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => fixture?.destroy());

  it('reads all five views and draws the four links in order, each with its state in words', async () => {
    await make({});
    expect(bff.networkView.calls.allArgs().map((a) => a[0]).sort()).toEqual(['local', 'overview', 'pipes', 'tor', 'vpn']);
    const links = Array.from(el('net-strip')!.querySelectorAll('li')).map((li) => li.getAttribute('data-testid'));
    expect(links).toEqual(['net-link-local', 'net-link-vpn', 'net-link-tor', 'net-link-pipes']);
    expect(el('net-link-vpn')!.textContent).toContain('Down');
    expect(el('net-link-vpn')!.textContent).toContain('1 egress tunnel(s) down');
    expect(el('net-link-local')!.textContent).toContain('Not connected');
    expect(el('net-link-local')!.textContent).toContain('Never checked');
    // the marker is decoration; the words carry the state
    expect(el('net-link-vpn')!.querySelector('.mark')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws visible controls: each link box, each tab and the pause button have a size', async () => {
    await make({});
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    for (const id of ['net-link-local', 'net-link-vpn', 'net-link-tor', 'net-link-pipes',
      'net-tab-vpn', 'net-tab-tor', 'net-tab-local', 'net-tab-pipes', 'net-pause', 'net-refresh']) {
      const r = el(id)!.getBoundingClientRect();
      expect(r.width).withContext(id).toBeGreaterThan(20);
      expect(r.height).withContext(id).toBeGreaterThan(10);
    }
    fixture.nativeElement.remove();
  });

  it('shows the VPN devices and tunnels, with bytes in words and a dash for an unsaid counter', async () => {
    await make({});
    expect(el('net-peers')!.textContent).toContain('node-b');
    expect(el('net-peers')!.textContent).toContain('Online');
    expect(el('net-tunnels')!.textContent).toContain('Down: the tunnel is not up');
    expect(el('net-tunnels')!.textContent).toContain('2.0 KiB');
    expect(el('net-tunnels')!.textContent).toContain('—');
  });

  it('says "Not connected" and why, never an empty table, when a source did not answer', async () => {
    await make({ vpn: VPN_OFF });
    expect(el('net-peers')).toBeNull();
    expect(el('net-tunnels')).toBeNull();
    expect(el('net-peers-off')!.textContent).toContain('Not connected.');
    expect(el('net-peers-off')!.textContent).toContain('not connected to the admin service');
    expect(el('net-tunnels-off')!.textContent).toContain('No node has reported');
  });

  it('a failed read clears every view and says so (no old number left looking current)', async () => {
    await make({});
    expect(el('net-strip')).not.toBeNull();
    bff.networkView.and.rejectWith(new Error('HTTP 503'));
    await fixture.componentInstance.refresh();
    fixture.detectChanges();
    expect(el('net-strip')).toBeNull();
    expect(el('net-error')!.textContent).toContain('HTTP 503');
    expect(el('net-error')!.getAttribute('role')).toBe('alert');
  });

  it('Tor: a domain admin sees no node column and no node clients; a superadmin sees both', async () => {
    await make({});
    (el('net-tab-tor') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-onions')!.querySelectorAll('thead th').length).toBe(5);
    expect(el('net-onions')!.textContent).toContain("The mesh's own");
    expect(el('net-clients')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    await make({}, true);
    (el('net-tab-tor') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-onions')!.querySelectorAll('thead th').length).toBe(6);
    expect(el('net-clients')!.textContent).toContain('Answering');
  });

  it('Local and Service pipes say why they are not connected', async () => {
    await make({});
    (el('net-tab-local') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-local-off')!.textContent).toContain('No node has reported its own links');
    expect(el('net-links')).toBeNull();
    (el('net-tab-pipes') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-pipes-off')!.textContent).toContain('Not connected.');
    expect(el('net-pipes-off')!.textContent).toContain('metrics query endpoint');
    expect(el('net-pipes')).toBeNull();
  });

  it('reads the VPN, Tor, Local and pipes views for the chosen window (1 h first), the overview without one', async () => {
    await make({});
    const args = () => bff.networkView.calls.allArgs() as unknown as [string, string | undefined][];
    expect(args().find((a) => a[0] === 'overview')![1]).toBeUndefined();
    for (const v of ['vpn', 'tor', 'local', 'pipes']) expect(args().find((a) => a[0] === v)![1]).withContext(v).toBe('1h');
    expect(el('net-window-1h')!.getAttribute('aria-pressed')).toBe('true');
    bff.networkView.calls.reset();
    (el('net-window-24h') as HTMLButtonElement).click();
    await settle();
    expect(el('net-window-24h')!.getAttribute('aria-pressed')).toBe('true');
    expect(el('net-window-1h')!.getAttribute('aria-pressed')).toBe('false');
    for (const v of ['vpn', 'tor', 'local', 'pipes']) expect(args().find((a) => a[0] === v)![1]).withContext(v).toBe('24h');
    // pressing the chosen window again reads nothing more
    bff.networkView.calls.reset();
    (el('net-window-24h') as HTMLButtonElement).click();
    await settle();
    expect(bff.networkView).not.toHaveBeenCalled();
  });

  it('the window buttons are a labelled group and have a size', async () => {
    await make({});
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    expect(el('net-windows')!.getAttribute('role')).toBe('group');
    expect(el('net-windows')!.getAttribute('aria-label')).toBe('Time window');
    for (const w of ['5m', '1h', '24h']) {
      const r = el('net-window-' + w)!.getBoundingClientRect();
      expect(r.width).withContext(w).toBeGreaterThan(20);
      expect(r.height).withContext(w).toBeGreaterThan(10);
    }
    fixture.nativeElement.remove();
  });

  it('tunnels show the share of the window up and the byte rates, a dash where history does not say', async () => {
    await make({});
    const row = el('net-tunnels')!.querySelector('tbody tr')!.textContent!;
    expect(row).toContain('75% of 60 report(s)');
    expect(row).toContain('3.0 KiB/s / —');
    expect(el('net-tunnels')!.querySelector('thead')!.textContent).toContain('Up (last hour)');
  });

  it('Local: each node with its interfaces and pings, the target named by its node', async () => {
    await make({ local: LOCAL });
    (el('net-tab-local') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-local-off')).toBeNull();
    const node = el('net-node-0')!;
    expect(node.getAttribute('data-state')).toBe('degraded');
    expect(node.textContent).toContain('node-b');
    expect(node.textContent).toContain('Needs a look: 1 item needs a look.');
    const links = el('net-links')!.textContent!;
    expect(links).toContain('eth0');
    expect(links).toContain('192.168.1.20/24');
    expect(links).toContain('1000 Mb/s');
    expect(links).toContain('2.0 KiB/s / 100 B/s');
    expect(links).toContain('100% of 58 report(s)');
    const probes = el('net-probes')!.textContent!;
    expect(probes).toContain('Gateway');
    expect(probes).toContain('Listed address (node node-c)');
    expect(probes).toContain('33% of packets lost (2 of 3)');
    expect(probes).toContain('12 ms');
    expect(probes).toContain('16.7%');
  });

  it('Service pipes: requests, failures and time to answer, a dash for a pipe with no series', async () => {
    await make({ pipes: PIPES }, true);
    (el('net-tab-pipes') as HTMLButtonElement).click();
    fixture.detectChanges();
    const rows = Array.from(el('net-pipes')!.querySelectorAll('tbody tr')).map((r) => r.textContent!);
    expect(rows[0]).toContain('Member service');
    expect(rows[0]).toContain('12/s');
    expect(rows[0]).toContain('0%');
    expect(rows[0]).toContain('42 ms');
    expect(rows[1]).toContain('No requests seen in the last hour');
    expect(rows[1]).toContain('—');
  });

  it('downloads the Local and pipes tables as CSV, window figures included', async () => {
    await make({ local: LOCAL, pipes: PIPES }, true);
    const spy = spyOn(fixture.componentInstance, 'download');
    (el('net-tab-local') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el('net-links-csv') as HTMLButtonElement).click();
    let [name, csv] = spy.calls.mostRecent().args;
    expect(name).toBe('node-interfaces.csv');
    expect(csv).toContain('node-b,brandb,eth0,up,Up,up,192.168.1.20/24,1000,1048576,512,0,0,1h,58,1,2048,100,0,');
    (el('net-probes-csv') as HTMLButtonElement).click();
    [name, csv] = spy.calls.mostRecent().args;
    expect(name).toBe('node-pings.csv');
    expect(csv).toContain('node-b,brandb,192.168.1.30,operator,node-c,degraded,33% of packets lost,3,2,33.3,12,1h,2,1,11.5,16.7,');
    (el('net-tab-pipes') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el('net-pipes-csv') as HTMLButtonElement).click();
    [name, csv] = spy.calls.mostRecent().args;
    expect(name).toBe('service-pipes.csv');
    expect(csv).toContain('hugmesh-wiki-bff-api,Gateway,Wiki service,degraded,No requests seen in the last hour,1h,,,');
  });

  it('the tabs follow the ARIA pattern: one tab stop, arrow keys move and focus', async () => {
    await make({});
    const vpnTab = el('net-tab-vpn') as HTMLButtonElement;
    expect(vpnTab.getAttribute('aria-selected')).toBe('true');
    expect(vpnTab.getAttribute('tabindex')).toBe('0');
    expect(el('net-tab-tor')!.getAttribute('tabindex')).toBe('-1');
    vpnTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.tab()).toBe('tor');
    expect(document.activeElement).toBe(el('net-tab-tor'));
    (el('net-tab-tor') as HTMLButtonElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.tab()).toBe('pipes');
  });

  it('reads again every 30 seconds until paused, and once more on resume', async () => {
    // Capture the timer instead of faking the clock: a faked clock would also stop the
    // setTimeout that settle() waits on.
    const ticks: Array<() => void> = [];
    const delays: number[] = [];
    spyOn(window, 'setInterval').and.callFake(((fn: () => void, ms: number) => {
      ticks.push(fn); delays.push(ms); return ticks.length as unknown as ReturnType<typeof setInterval>;
    }) as never);
    const cleared = spyOn(window, 'clearInterval').and.callThrough();
    await make({});
    const reads = () => bff.networkView.calls.allArgs().filter((a) => a[0] === 'overview').length;
    expect(reads()).toBe(1);
    expect(delays).toEqual([NETWORK_REFRESH_MS]);
    ticks[0]();
    await settle();
    expect(reads()).toBe(2);
    (el('net-pause') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(cleared).toHaveBeenCalled();
    expect(el('net-pause')!.getAttribute('aria-pressed')).toBe('true');
    expect(el('net-when')!.textContent).toContain('Paused');
    expect(ticks.length).toBe(1);
    (el('net-pause') as HTMLButtonElement).click();
    await settle();
    expect(reads()).toBe(3);
    expect(ticks.length).toBe(2);
  });

  it('downloads each table as CSV', async () => {
    await make({});
    const spy = spyOn(fixture.componentInstance, 'download');
    (el('net-tunnels-csv') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalled();
    const [name, csv] = spy.calls.mostRecent().args;
    expect(name).toBe('egress-vpn-tunnels.csv');
    expect(csv.split('\r\n')[0]).toBe('hostname,domain,state,label,agent_outcome,interface,last_handshake,rx_bytes,'
      + 'tx_bytes,reported_at,window,window_reports,window_up_share,window_rx_bytes_per_sec,window_tx_bytes_per_sec');
    expect(csv).toContain('node-b,brandb,down,Down: the tunnel is not up,failed,wg0,,2048,,' + T + ',1h,60,0.75,3072,');
  });
});

describe('network CSV and bytes helpers', () => {
  it('quotes commas, quotes and line breaks, and defuses spreadsheet formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell(null)).toBe('');
    expect(toCsv(['a', 'b'], [[1, 'x']])).toBe('a,b\r\n1,x\r\n');
  });

  it('formats rates, shares and round trips, with a dash when the history does not say', () => {
    expect(formatRate(null)).toBe('—');
    expect(formatRate(0)).toBe('0 B/s');
    expect(formatRate(1536)).toBe('1.5 KiB/s');
    expect(formatShare(undefined)).toBe('—');
    expect(formatShare(1)).toBe('100%');
    expect(formatShare(0.996)).toBe('99%');
    expect(formatShare(0.25)).toBe('25%');
    expect(formatMs(null)).toBe('—');
    expect(formatMs(0.45)).toBe('0.5 ms');
    expect(formatMs(42.2)).toBe('42 ms');
    expect(upInWindow(null)).toBe('No history yet');
    expect(upInWindow({ window: '5m', samples: 0 })).toBe('No history yet');
    expect(upInWindow({ window: '5m', samples: 4, upShare: null })).toBe('4 report(s), state not said');
    expect(upInWindow({ window: '5m', samples: 4, upShare: 0.5 })).toBe('50% of 4 report(s)');
  });

  it('formats bytes in binary units and a dash when unsaid', () => {
    expect(formatBytes(undefined)).toBe('—');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KiB');
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5.0 GiB');
  });
});
