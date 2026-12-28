import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HomeBuildingComponent, buildingLink, domainChoices, notRunning } from './home-building.component';
import { BffService, HomeSettings } from '../bff.service';
import { BffHttpError } from '../mfa/step-up-error';

const SUPER: HomeSettings = { hostDomain: 'shop.example', signInDomain: 'default', canChange: true };
const ADMIN: HomeSettings = { hostDomain: 'shop.example', signInDomain: 'default', canChange: false };
const EVERY: HomeSettings = { hostDomain: null, signInDomain: 'default', canChange: true };

describe('Home and buildings helpers', () => {
  it('links the building app only on a real domain name', () => {
    expect(buildingLink('shop.example')).toBe('https://shop.example/building');
    expect(buildingLink(null)).toBeNull();
    expect(buildingLink('javascript:alert(1)')).toBeNull();
    expect(buildingLink('shop')).toBeNull();
  });

  it('offers the registry domains and keeps a current choice the registry lacks', () => {
    expect(domainChoices(['a.example', 'b.example'], 'a.example')).toEqual(['a.example', 'b.example']);
    expect(domainChoices(['a.example'], 'old.example')).toEqual(['old.example', 'a.example']);
    expect(domainChoices(['a.example', 'Not A Domain'], null)).toEqual(['a.example']);
  });

  it('reads 404, 502 and 503 as the home service not running, anything else as a failure', () => {
    for (const s of [404, 502, 503]) expect(notRunning(new BffHttpError('x', s, null))).toBeTrue();
    expect(notRunning(new BffHttpError('x', 403, null))).toBeFalse();
    expect(notRunning(new Error('network'))).toBeFalse();
  });
});

describe('HomeBuildingComponent', () => {
  let fixture: ComponentFixture<HomeBuildingComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const flush = async () => { await fixture.whenStable(); fixture.detectChanges(); };

  async function make(result: HomeSettings | Error, domains: string[] = ['shop.example', 'blog.example']): Promise<void> {
    bff = jasmine.createSpyObj<BffService>('BffService', ['homeSettings', 'setHomeHostDomain', 'listDomains']);
    if (result instanceof Error) bff.homeSettings.and.rejectWith(result);
    else bff.homeSettings.and.resolveTo(result);
    bff.listDomains.and.resolveTo(domains.map((d) => ({ clusterDomain: d }) as never));
    await TestBed.configureTestingModule({
      imports: [HomeBuildingComponent], providers: [{ provide: BffService, useValue: bff }],
    }).compileComponents();
    fixture = TestBed.createComponent(HomeBuildingComponent);
    fixture.detectChanges();
    await flush(); await flush();
  }

  it('shows the chosen domain, the sign-in it serves and a link to the app', async () => {
    await make(SUPER);
    expect(q('home-domain')!.textContent).toContain('shop.example');
    expect(q('home-sign-in')!.textContent).toContain("The mesh's own sign-in");
    expect((q('home-link') as HTMLAnchorElement).href).toBe('https://shop.example/building');
  });

  it('lets a superadmin pick another domain and save it', async () => {
    await make(SUPER);
    bff.setHomeHostDomain.and.resolveTo({ ...SUPER, hostDomain: 'blog.example' });
    const save = q('home-save') as HTMLButtonElement;
    expect(save.disabled).withContext('nothing changed yet').toBeTrue();
    const sel = q('home-pick') as HTMLSelectElement;
    sel.value = 'blog.example';
    sel.dispatchEvent(new Event('change'));
    await flush();
    expect(save.disabled).toBeFalse();
    save.click();
    await flush();
    expect(bff.setHomeHostDomain).toHaveBeenCalledWith('blog.example');
    expect(q('home-domain')!.textContent).toContain('blog.example');
    expect(q('home-saved')!.textContent).toContain('now answers on blog.example');
  });

  it('lets a superadmin switch it back to every domain', async () => {
    await make(SUPER);
    bff.setHomeHostDomain.and.resolveTo(EVERY);
    const sel = q('home-pick') as HTMLSelectElement;
    sel.value = '';
    sel.dispatchEvent(new Event('change'));
    await flush();
    (q('home-save') as HTMLButtonElement).click();
    await flush();
    expect(bff.setHomeHostDomain).toHaveBeenCalledWith(null);
    expect(q('home-domain')!.textContent).toContain('Every domain');
    expect(q('home-link')).toBeNull();
  });

  it('shows an admin the choice without a way to change it, and asks for no domain list', async () => {
    await make(ADMIN);
    expect(q('home-domain')!.textContent).toContain('shop.example');
    expect(q('home-pick')).toBeNull();
    expect(q('home-readonly')!.textContent).toContain('Only a superadmin');
    expect(bff.listDomains).not.toHaveBeenCalled();
  });

  it('says plainly when the home service is not running', async () => {
    await make(new BffHttpError('Not Found', 404, null));
    expect(q('home-missing')!.textContent).toContain('not running on this mesh');
    expect(q('home-error')).toBeNull();
    expect(q('home-facts')).toBeNull();
  });

  it('says why when reading fails another way', async () => {
    await make(new BffHttpError('Forbidden', 403, null));
    expect(q('home-error')!.textContent).toContain('could not be read');
    expect(q('home-missing')).toBeNull();
  });

  it('keeps the choice and says why when saving is refused', async () => {
    await make(SUPER);
    bff.setHomeHostDomain.and.rejectWith(new BffHttpError('Only a superadmin can choose the domain.', 403, null));
    const sel = q('home-pick') as HTMLSelectElement;
    sel.value = 'blog.example';
    sel.dispatchEvent(new Event('change'));
    await flush();
    (q('home-save') as HTMLButtonElement).click();
    await flush();
    expect(q('home-error')!.textContent).toContain('Not saved');
    expect(q('home-domain')!.textContent).toContain('shop.example');
  });
});
