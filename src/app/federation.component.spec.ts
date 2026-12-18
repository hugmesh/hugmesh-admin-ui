import { TestBed } from '@angular/core/testing';
import { FederationComponent } from './federation.component';
import { BffService, FederationOverview } from './bff.service';
import { BffHttpError } from './mfa/step-up-error';

function overview(over: Partial<FederationOverview> = {}): FederationOverview {
  return {
    service: 'akkoma', configured: true, kinds: ['reject', 'media_removal'], supportsRelays: true,
    enforcing: true, liveReadable: true, rules: [], unmanaged: [], peers: [], relays: [], ...over,
  };
}

describe('FederationComponent', () => {
  let bff: jasmine.SpyObj<BffService>;

  function create() {
    const fixture = TestBed.createComponent(FederationComponent);
    fixture.detectChanges();
    return fixture;
  }
  async function settle(fixture: ReturnType<typeof create>) {
    await fixture.componentInstance.ngOnInit();
    fixture.detectChanges();
  }
  const q = (f: ReturnType<typeof create>, sel: string) => (f.nativeElement as HTMLElement).querySelector(sel);

  beforeEach(() => {
    bff = jasmine.createSpyObj<BffService>('BffService', [
      'federationOverview', 'federationAudit', 'federationAddRule', 'federationRemoveRule', 'federationRelay', 'federationSetEnforcement',
    ]);
    bff.federationOverview.and.resolveTo(overview());
    bff.federationAudit.and.resolveTo([]);
    TestBed.configureTestingModule({ imports: [FederationComponent], providers: [{ provide: BffService, useValue: bff }] });
  });

  it('says there are no rules and no peers on a fresh mesh, rather than showing an empty table', async () => {
    const f = create();
    await settle(f);
    expect(q(f, '[data-testid="fed-no-rules"]')).not.toBeNull();
    expect(q(f, '[data-testid="fed-no-peers"]')).not.toBeNull();
    expect(q(f, '[data-testid="fed-no-audit"]')).not.toBeNull();
  });

  it('shows each rule with an honest status word, never just "applied"', async () => {
    bff.federationOverview.and.resolveTo(overview({
      rules: [
        { domain: 'bad.example', kind: 'reject', status: 'applied', reason: 'spam' },
        { domain: 'later.example', kind: 'reject', status: 'pending', detail: 'needs restart' },
        { domain: 'gone.example', kind: 'reject', status: 'drifted' },
      ],
    }));
    const f = create();
    await settle(f);
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Live');
    expect(text).toContain('Pending (not live yet)');
    expect(text).toContain('Not live any more');
    expect(text).toContain('needs restart');
  });

  it('shows the service note when the policy engine is off or no credential exists', async () => {
    bff.federationOverview.and.resolveTo(overview({ configured: false, note: 'no admin credential' }));
    const f = create();
    await settle(f);
    expect(q(f, '[data-testid="fed-note"]')?.textContent).toContain('no admin credential');
  });

  it('explains why the engine switch is unavailable when there is no admin credential', async () => {
    bff.federationOverview.and.resolveTo(overview({ configured: false, enforcing: false, liveReadable: false }));
    const f = create();
    await settle(f);
    expect(q(f, '[data-testid="fed-engine-unavailable"]')?.textContent).toContain('no admin credential');
    expect(q(f, '[data-testid="fed-engine-on-disabled"]')?.hasAttribute('disabled')).toBeTrue();
    expect(q(f, '[data-testid="fed-engine-on"]')).toBeNull();
  });

  it('adds a rule through the BFF, reports it, and reloads', async () => {
    bff.federationAddRule.and.resolveTo({ status: 'applied' });
    const f = create();
    await settle(f);
    f.componentInstance.domain = ' bad.example ';
    f.componentInstance.reason = 'spam';
    const before = bff.federationOverview.calls.count();
    await f.componentInstance.addRule();
    expect(bff.federationAddRule).toHaveBeenCalledWith('akkoma', 'reject', 'bad.example', 'spam');
    expect(bff.federationOverview.calls.count()).toBeGreaterThan(before);
    expect(f.componentInstance.note()?.text).toContain('is live');
  });

  it('reports a pending change as pending and a refusal as an error', async () => {
    const f = create();
    await settle(f);
    f.componentInstance.domain = 'x.example';
    bff.federationAddRule.and.resolveTo({ status: 'pending', detail: 'restart needed' });
    await f.componentInstance.addRule();
    expect(f.componentInstance.note()?.text).toContain('pending');
    f.componentInstance.domain = 'y.example';
    bff.federationAddRule.and.resolveTo({ status: 'failed', detail: '403' });
    await f.componentInstance.addRule();
    expect(f.componentInstance.note()?.kind).toBe('err');
  });

  it('refuses an empty server name without calling the BFF', async () => {
    const f = create();
    await settle(f);
    await f.componentInstance.addRule();
    expect(bff.federationAddRule).not.toHaveBeenCalled();
    expect(f.componentInstance.note()?.kind).toBe('err');
  });

  it('opens the inline step-up section on a step-up 403 and retries the same change', async () => {
    const stepUp = new BffHttpError('federation rule change requires step-up', 403, 'X-FederationPolicy-StepUp');
    bff.federationAddRule.and.returnValues(Promise.reject(stepUp), Promise.resolve({ status: 'applied' }));
    const f = create();
    await settle(f);
    f.componentInstance.domain = 'bad.example';
    await f.componentInstance.addRule();
    expect(f.componentInstance.stepUpChallenge()).not.toBeNull();
    expect(bff.federationAddRule).toHaveBeenCalledTimes(1);
    await f.componentInstance.onStepUpSatisfied();
    expect(bff.federationAddRule).toHaveBeenCalledTimes(2);
    expect(f.componentInstance.stepUpChallenge()).toBeNull();
  });

  it('an ordinary failure is an inline error, not a step-up prompt', async () => {
    bff.federationAddRule.and.returnValue(Promise.reject(new Error('boom')));
    const f = create();
    await settle(f);
    f.componentInstance.domain = 'bad.example';
    await f.componentInstance.addRule();
    expect(f.componentInstance.stepUpChallenge()).toBeNull();
    expect(f.componentInstance.note()?.text).toContain('boom');
  });

  it('only offers relays for a service that has them', async () => {
    bff.federationOverview.and.resolveTo(overview({ service: 'matrix', kinds: ['forbid', 'allow'], supportsRelays: false }));
    const f = create();
    await settle(f);
    expect(q(f, '[data-testid="fed-relay-url"]')).toBeNull();
  });

  it('switching service loads that service', async () => {
    const f = create();
    await settle(f);
    await f.componentInstance.select('matrix');
    expect(bff.federationOverview).toHaveBeenCalledWith('matrix');
  });

  it('offers to turn the policy engine on when it is off, and does it via the BFF', async () => {
    bff.federationOverview.and.resolveTo(overview({ enforcing: false }));
    bff.federationSetEnforcement.and.resolveTo({ status: 'applied' } as never);
    const f = create();
    await settle(f);
    expect(q(f, '[data-testid="fed-engine-off"]')).not.toBeNull();
    await f.componentInstance.setEnforcement(true);
    expect(bff.federationSetEnforcement).toHaveBeenCalledWith('akkoma', true);
  });

  it('does not show the engine prompt when it is already on', async () => {
    const f = create();
    await settle(f);
    expect(q(f, '[data-testid="fed-engine-off"]')).toBeNull();
  });
});
