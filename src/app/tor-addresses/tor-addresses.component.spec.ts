import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BffService, DomainCapability, TorNodeView } from '../bff.service';
import { SessionService } from '../session.service';
import {
  TOR_DISABLE_WARNING, TOR_PLATFORM_OFF_WARNING, TOR_PLATFORM_ON_WARNING, TOR_RENEW_WARNING, TorAddressesComponent,
} from './tor-addresses.component';

const A = 'a'.repeat(56) + '.onion';
const S = 's'.repeat(56) + '.onion';
const B = 'b'.repeat(56) + '.onion';

function cap(domain: string, granted: boolean, enabled: boolean): DomainCapability {
  return { id: domain, domain, capability: 'tor-onion', granted, enabled, generation: 1 };
}

function node(domains: Record<string, string>, primary: string | null = A): TorNodeView {
  return { node: 'fp-1', registered: true, primary, domains };
}

describe('TorAddressesComponent (hugmesh-generator#652)', () => {
  let fixture: ComponentFixture<TorAddressesComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const el = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  async function make(nodes: TorNodeView[] | Error, caps: DomainCapability[] = [], superadmin = false) {
    bff = jasmine.createSpyObj<BffService>('BffService', [
      'torNodes', 'torRequestNewAddress', 'domainCapabilities',
      'setDomainCapabilityGranted', 'setDomainCapabilityEnabled',
    ]);
    bff.domainCapabilities.and.resolveTo(caps);
    bff.setDomainCapabilityGranted.and.resolveTo({} as DomainCapability);
    bff.setDomainCapabilityEnabled.and.resolveTo({} as DomainCapability);
    if (nodes instanceof Error) bff.torNodes.and.rejectWith(nodes);
    else bff.torNodes.and.resolveTo(nodes);
    await TestBed.configureTestingModule({
      imports: [TorAddressesComponent],
      providers: [
        { provide: BffService, useValue: bff },
        { provide: SessionService, useValue: { isSuperadmin: () => superadmin } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TorAddressesComponent);
    fixture.detectChanges();
    await settle();
  }

  /** Let every promise the component chained finish, then repaint (zoneless: only tracked tasks are awaited). */
  async function settle() {
    await new Promise((r) => setTimeout(r, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function type(id: string, value: string) {
    const input = el(id) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('lists each domain once with every address the nodes reported, and the mesh own address apart', async () => {
    await make([node({ shop: S, brandb: B }), node({ shop: S })]);
    expect(el('tor-row-brandb')).toBeTruthy();
    expect(el('tor-row-shop')!.textContent).toContain(S);
    expect(fixture.nativeElement.querySelectorAll('[data-testid^="tor-row-"]').length).toBe(2);
    expect(el('tor-primary')!.textContent).toContain(A);
    // the mesh's own address has no New address button
    expect(el('tor-primary')!.querySelector('button')).toBeNull();
  });

  it('asks first: nothing is sent until the domain key is typed again', async () => {
    await make([node({ shop: S })]);
    el('tor-ask-shop')!.click();
    fixture.detectChanges();
    expect(el('tor-confirm-shop')!.textContent).toContain(TOR_RENEW_WARNING);
    const go = el('tor-go-shop') as HTMLButtonElement;
    expect(go.disabled).toBeTrue();
    await type('tor-typed-shop', 'shopp');
    expect((el('tor-go-shop') as HTMLButtonElement).disabled).toBeTrue();
    expect(bff.torRequestNewAddress).not.toHaveBeenCalled();
  });

  it('Cancel closes the confirmation and sends nothing', async () => {
    await make([node({ shop: S })]);
    el('tor-ask-shop')!.click();
    fixture.detectChanges();
    el('tor-cancel-shop')!.click();
    fixture.detectChanges();
    expect(el('tor-confirm-shop')).toBeNull();
    expect(bff.torRequestNewAddress).not.toHaveBeenCalled();
  });

  it('with the key retyped, sends the request for THAT domain and says what happens next', async () => {
    await make([node({ shop: S, brandb: B })]);
    bff.torRequestNewAddress.and.resolveTo({ domain: 'shop', requestCount: 2, status: 'requested' });
    el('tor-ask-shop')!.click();
    fixture.detectChanges();
    await type('tor-typed-shop', 'shop');
    (el('tor-go-shop') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(bff.torRequestNewAddress).toHaveBeenCalledOnceWith('shop', 'shop');
    expect(el('tor-notice-shop')!.textContent).toContain('request 2');
    expect(el('tor-confirm-shop')).toBeNull();
    expect(el('tor-notice-brandb')).toBeNull();
  });

  it('shows a refusal inline and keeps the confirmation for another try', async () => {
    await make([node({ shop: S })]);
    bff.torRequestNewAddress.and.rejectWith(new Error('Not your domain.'));
    el('tor-ask-shop')!.click();
    fixture.detectChanges();
    await type('tor-typed-shop', 'shop');
    (el('tor-go-shop') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el('tor-error-shop')!.textContent).toContain('Not changed: Not your domain.');
    expect(el('tor-notice-shop')).toBeNull();
  });

  it('says so when no domain has its own address, and when the list cannot be read', async () => {
    await make([node({})]);
    expect(el('tor-empty')).toBeTruthy();
    TestBed.resetTestingModule();
    await make(new Error('HTTP 503'));
    expect(el('tor-load-error')!.textContent).toContain('HTTP 503');
    expect(el('tor-empty')).toBeNull();
  });

  describe('turning Tor on from the web', () => {
    const G = ' global';

    it('shows each domain where it is on the way to an address', async () => {
      await make([node({ live: S })], [cap('live', true, true), cap('idle', true, false), cap('none', false, false), cap('wait', true, true)]);
      expect(el('tor-state-live')!.textContent).toContain('On');
      expect(el('tor-state-idle')!.textContent).toContain('Allowed, not turned on');
      expect(el('tor-state-none')!.textContent).toContain('Off');
      expect(el('tor-state-wait')!.textContent).toContain('waiting for the Tor nodes');
    });

    it('an enabled domain is blocked, not waiting, while the platform switch is off', async () => {
      await make([node({})], [cap(G, false, false), cap('wait', true, true)]);
      expect(el('tor-state-wait')!.textContent).toContain('waiting for the platform switch');
    });

    it('a domain admin turns Tor on for their own domain and cannot touch the platform or permission', async () => {
      await make([node({})], [cap('shop', true, false)], false);
      expect(el('tor-platform-on')).toBeNull();
      expect(el('tor-grant-shop')).toBeNull();
      el('tor-enable-shop')!.click();
      await settle();
      expect(bff.setDomainCapabilityEnabled).toHaveBeenCalledOnceWith('shop', 'tor-onion', true);
    });

    it('tells a domain admin to ask a superadmin when Tor is not allowed for their domain', async () => {
      await make([node({})], [cap('shop', false, false)], false);
      expect(el('tor-hint-shop')!.textContent).toContain('Ask a superadmin');
      expect(el('tor-enable-shop')).toBeNull();
    });

    it('the platform switch asks first and sends nothing until its word is typed', async () => {
      await make([node({})], [], true);
      expect(el('tor-platform-state')!.textContent).toContain('Not managed here');
      el('tor-platform-on')!.click();
      fixture.detectChanges();
      expect(el('tor-pending')!.textContent).toContain(TOR_PLATFORM_ON_WARNING);
      expect((el('tor-pending-go') as HTMLButtonElement).disabled).toBeTrue();
      await type('tor-pending-typed', 'tor');
      expect((el('tor-pending-go') as HTMLButtonElement).disabled).toBeTrue();
      expect(bff.setDomainCapabilityGranted).not.toHaveBeenCalled();
      await type('tor-pending-typed', 'tor-onion');
      el('tor-pending-go')!.click();
      await settle();
      expect(bff.setDomainCapabilityGranted).toHaveBeenCalledOnceWith(' global', 'tor-onion', true);
    });

    it('turning the platform off warns that every address goes, and sends granted=false', async () => {
      await make([node({})], [cap(G, true, false)], true);
      expect(el('tor-platform-on')).toBeNull();
      el('tor-platform-off')!.click();
      fixture.detectChanges();
      expect(el('tor-pending')!.textContent).toContain(TOR_PLATFORM_OFF_WARNING);
      await type('tor-pending-typed', 'tor-onion');
      el('tor-pending-go')!.click();
      await settle();
      expect(bff.setDomainCapabilityGranted).toHaveBeenCalledOnceWith(' global', 'tor-onion', false);
    });

    it('turning a domain off asks for its key name first', async () => {
      await make([node({})], [cap('shop', true, true)], false);
      el('tor-disable-shop')!.click();
      fixture.detectChanges();
      expect(el('tor-pending')!.textContent).toContain(TOR_DISABLE_WARNING);
      await type('tor-pending-typed', 'shop');
      el('tor-pending-go')!.click();
      await settle();
      expect(bff.setDomainCapabilityEnabled).toHaveBeenCalledOnceWith('shop', 'tor-onion', false);
    });

    it('a superadmin allows a domain that has no row yet', async () => {
      await make([node({})], [], true);
      await type('tor-allow-input', '  Acme ');
      el('tor-allow-go')!.click();
      await settle();
      expect(bff.setDomainCapabilityGranted).toHaveBeenCalledOnceWith('acme', 'tor-onion', true);
    });

    it('shows a refusal inline instead of swallowing it', async () => {
      await make([node({})], [cap('shop', true, false)], false);
      bff.setDomainCapabilityEnabled.and.rejectWith(new Error('Not your domain.'));
      el('tor-enable-shop')!.click();
      await settle();
      expect(el('tor-action-error')!.textContent).toContain('Not your domain.');
    });
  });
});
