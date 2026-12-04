import { TestBed } from '@angular/core/testing';
import { BffService } from './bff.service';
import { SuperadminGoLiveComponent } from './superadmin-go-live.component';

describe('SuperadminGoLiveComponent', () => {
  const bff = jasmine.createSpyObj<BffService>('BffService', ['goLiveProviders', 'goLiveStatus']);

  beforeEach(async () => {
    bff.goLiveProviders.and.resolveTo({
      exposureModels: [],
      providers: [{ key: 'cloudflare-tunnel', label: 'Cloudflare Tunnel', exposureModel: 'tunnel', deepLink: 'https://one.dash.cloudflare.com/',
        requiredInputs: ['tunnelToken'], artifacts: [], apiDriver: false, notes: 'n' }],
    });
    bff.goLiveStatus.and.resolveTo({ enabled: false, intents: [] });
    await TestBed.configureTestingModule({ imports: [SuperadminGoLiveComponent], providers: [{ provide: BffService, useValue: bff }] }).compileComponents();
  });

  it('works the four hostnames out from the typed domain, wildcard included', async () => {
    const f = TestBed.createComponent(SuperadminGoLiveComponent);
    await f.componentInstance.ngOnInit();
    f.componentInstance.setDomain('Example.COM');
    expect(f.componentInstance.hostnames().map((h) => h.host)).toEqual(['example.com', '*.example.com', 'hs.example.com', 'assistant.example.com']);
  });

  it('says plainly when recording is switched off', async () => {
    const f = TestBed.createComponent(SuperadminGoLiveComponent);
    await f.componentInstance.ngOnInit();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid="gl-recording"]').textContent).toContain('switched off');
    expect(f.nativeElement.querySelector('[data-testid="gl-cloudflare-steps"]')).not.toBeNull();
  });
});
