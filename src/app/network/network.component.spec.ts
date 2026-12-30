import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  BffService, NetworkOverview, NetworkPending, NetworkTor, NetworkViewMap, NetworkVpn,
} from '../bff.service';
import { SessionService } from '../session.service';
import { NETWORK_REFRESH_MS, NetworkComponent, csvCell, formatBytes, toCsv } from './network.component';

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
      interfaceName: 'wg0', lastHandshakeAt: null, rxBytes: 2048, txBytes: null, reportedAt: T },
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

const PENDING: NetworkPending = {
  checkedAt: T, source: { connected: false, reason: 'The nodes do not report their own links and probes yet.', items: [] },
};

describe('NetworkComponent (hugmesh-generator#1575)', () => {
  let fixture: ComponentFixture<NetworkComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const el = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  async function make(views: Partial<NetworkViewMap> | Error, superadmin = false) {
    bff = jasmine.createSpyObj<BffService>('BffService', ['networkView']);
    const all: NetworkViewMap = { overview: OVERVIEW, vpn: VPN, tor: TOR, local: PENDING, pipes: PENDING,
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
    expect(el('net-onions')!.querySelectorAll('thead th').length).toBe(4);
    expect(el('net-onions')!.textContent).toContain("The mesh's own");
    expect(el('net-clients')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    await make({}, true);
    (el('net-tab-tor') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-onions')!.querySelectorAll('thead th').length).toBe(5);
    expect(el('net-clients')!.textContent).toContain('Answering');
  });

  it('Local and Service pipes say why they are not connected', async () => {
    await make({});
    (el('net-tab-local') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-local-off')!.textContent).toContain('do not report their own links');
    (el('net-tab-pipes') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el('net-pipes-off')!.textContent).toContain('Not connected.');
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
    expect(csv.split('\r\n')[0]).toBe('hostname,domain,state,label,agent_outcome,interface,last_handshake,rx_bytes,tx_bytes,reported_at');
    expect(csv).toContain('node-b,brandb,down,Down: the tunnel is not up,failed,wg0,,2048,,');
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

  it('formats bytes in binary units and a dash when unsaid', () => {
    expect(formatBytes(undefined)).toBe('—');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KiB');
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5.0 GiB');
  });
});
