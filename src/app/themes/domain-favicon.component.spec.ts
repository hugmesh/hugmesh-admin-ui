import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BffService, DomainResponse } from '../bff.service';
import { BffHttpError } from '../mfa/step-up-error';
import {
  DomainFaviconComponent, FAVICON_MAX_BYTES, checkFaviconFile, domainForHost, hostCandidates,
} from './domain-favicon.component';

const png = () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
const domainRow = (clusterDomain: string) => ({ clusterDomain } as DomainResponse);

describe('checkFaviconFile', () => {
  it('lets the accepted types through by extension or by type', () => {
    expect(checkFaviconFile({ name: 'a.png', type: 'image/png', size: 100 })).toBe('');
    expect(checkFaviconFile({ name: 'a.ico', type: '', size: 100 })).toBe('');
    expect(checkFaviconFile({ name: 'icon', type: 'image/webp', size: 100 })).toBe('');
    expect(checkFaviconFile({ name: 'a.gif', type: 'image/gif', size: FAVICON_MAX_BYTES })).toBe('');
  });

  it('refuses SVG by name and by type, and says why', () => {
    expect(checkFaviconFile({ name: 'a.svg', type: '', size: 100 })).toContain('SVG');
    expect(checkFaviconFile({ name: 'a.png', type: 'image/svg+xml', size: 100 })).toContain('carry script');
  });

  it('refuses an empty file, a file over 64 KB and other types', () => {
    expect(checkFaviconFile({ name: 'a.png', type: 'image/png', size: 0 })).toContain('empty');
    expect(checkFaviconFile({ name: 'a.png', type: 'image/png', size: FAVICON_MAX_BYTES + 1 })).toContain('limit is 64 KB');
    expect(checkFaviconFile({ name: 'a.jpg', type: 'image/jpeg', size: 100 })).toContain('PNG, ICO, GIF or WebP');
  });
});

describe('hostCandidates / domainForHost', () => {
  it('lists a host and its parent domains, longest first, never a bare TLD', () => {
    expect(hostCandidates('admin.brand.example.org')).toEqual(['admin.brand.example.org', 'brand.example.org', 'example.org']);
    expect(hostCandidates('Example.org.')).toEqual(['example.org']);
  });

  it('has nothing to offer for localhost or an IP address', () => {
    expect(hostCandidates('localhost')).toEqual([]);
    expect(hostCandidates('10.0.0.1')).toEqual([]);
    expect(hostCandidates('')).toEqual([]);
  });

  it('picks the longest registered domain the host falls under', () => {
    expect(domainForHost('a.brand.example.org', ['example.org', 'brand.example.org'])).toBe('brand.example.org');
    expect(domainForHost('other.net', ['example.org'])).toBeNull();
  });
});

describe('DomainFaviconComponent', () => {
  let fixture: ComponentFixture<DomainFaviconComponent>;
  let c: DomainFaviconComponent;
  let bff: jasmine.SpyObj<BffService>;
  const el = () => fixture.nativeElement as HTMLElement;
  const q = (id: string) => el().querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  async function start(host: string): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [DomainFaviconComponent],
      providers: [{ provide: BffService, useValue: bff }, provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(DomainFaviconComponent);
    c = fixture.componentInstance;
    c.host = host;
    // The first change detection starts ngOnInit; calling it again returns that same run,
    // so this waits for its BFF calls without starting a second one.
    fixture.detectChanges();
    await c.ngOnInit();
    fixture.detectChanges();
  }

  /** A stand-in for the file input after a pick. */
  function picked(file: File): HTMLInputElement {
    return { files: [file] as unknown as FileList, value: 'C:\\fakepath\\' + file.name } as unknown as HTMLInputElement;
  }

  beforeEach(() => {
    bff = jasmine.createSpyObj<BffService>('BffService', ['listDomains', 'faviconGet', 'faviconSet', 'faviconClear']);
    bff.listDomains.and.resolveTo([]);
    bff.faviconGet.and.resolveTo(null);
    bff.faviconSet.and.resolveTo({
      clusterDomain: 'example.org', contentType: 'image/png', width: 32, height: 32, bytes: 4, etag: 'e',
    });
    bff.faviconClear.and.resolveTo();
  });

  afterEach(() => fixture?.destroy());

  it('a superadmin starts on the domain this console is open on, from the registry list', async () => {
    bff.listDomains.and.resolveTo([domainRow('other.net'), domainRow('example.org')]);
    await start('admin.example.org');
    expect(bff.faviconGet).toHaveBeenCalledOnceWith('example.org');
    expect((q('fav-domain') as HTMLSelectElement).value).toBe('example.org');
    expect(q('fav-default')!.textContent).toContain('platform default');
  });

  it('a superadmin can switch to another domain', async () => {
    bff.listDomains.and.resolveTo([domainRow('other.net'), domainRow('example.org')]);
    await start('admin.example.org');
    bff.faviconGet.and.resolveTo(png());
    await c.choose('other.net');
    fixture.detectChanges();
    expect(bff.faviconGet).toHaveBeenCalledWith('other.net');
    expect(c.domain()).toBe('other.net');
    expect(q('fav-previews')).not.toBeNull();
  });

  it('a domain admin, who cannot list the registry, gets the first host domain the mesh does not refuse', async () => {
    bff.faviconGet.and.callFake(async (d: string) => {
      if (d === 'admin.example.org') throw new BffHttpError('not yours', 403, null);
      return png();
    });
    await start('admin.example.org');
    expect(bff.faviconGet.calls.allArgs()).toEqual([['admin.example.org'], ['example.org']]);
    expect(c.domain()).toBe('example.org');
    expect(q('fav-error')).toBeNull();
  });

  it('draws the own icon at 16, 32 and 64 px, with alt text', async () => {
    bff.faviconGet.and.resolveTo(png());
    await start('example.org');
    const imgs = Array.from(el().querySelectorAll('[data-testid="fav-previews"] img')) as HTMLImageElement[];
    expect(imgs.map((i) => i.width)).toEqual([16, 32, 64]);
    expect(imgs[0].alt).toContain('example.org at 16 pixels');
    expect(imgs[0].src).toMatch(/^blob:/);
    expect(q('fav-details')!.textContent).toContain('PNG');
    expect(q('fav-reset')).not.toBeNull();
  });

  it('asks for the domain when none of the host domains is the admin\'s', async () => {
    bff.faviconGet.and.rejectWith(new BffHttpError('not yours', 403, null));
    await start('localhost');
    expect(q('fav-typed-form')).not.toBeNull();
    expect(q('fav-card')).toBeNull();
    bff.faviconGet.and.resolveTo(null);
    c.typed.set('Example.org');
    await c.chooseTyped();
    fixture.detectChanges();
    expect(bff.faviconGet).toHaveBeenCalledWith('example.org');
    expect(q('fav-card')).not.toBeNull();
  });

  it('a refused typed domain says so in words', async () => {
    await start('localhost');
    bff.faviconGet.and.rejectWith(new BffHttpError('forbidden', 403, null));
    c.typed.set('other.net');
    await c.chooseTyped();
    fixture.detectChanges();
    expect(q('fav-error')!.textContent).toContain('do not have permission');
  });

  it('uploads the picked file as it is and shows what was stored', async () => {
    await start('example.org');
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'icon.png', { type: 'image/png' });
    const input = picked(file);
    await c.upload(input);
    fixture.detectChanges();
    expect(bff.faviconSet).toHaveBeenCalledOnceWith('example.org', file);
    expect(q('fav-previews')).not.toBeNull();
    expect(q('fav-details')!.textContent).toContain('PNG, 32 × 32 px');
    expect(q('fav-notice')!.textContent).toContain('Saved');
    expect(input.value).toBe('');
  });

  it('refuses an SVG before sending it', async () => {
    await start('example.org');
    await c.upload(picked(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })));
    fixture.detectChanges();
    expect(bff.faviconSet).not.toHaveBeenCalled();
    expect(q('fav-error')!.textContent).toContain('SVG');
  });

  it('shows the mesh\'s own reason when it refuses the file', async () => {
    await start('example.org');
    bff.faviconSet.and.rejectWith(new BffHttpError('the icon must be square (this one is 32 x 16).', 400, null));
    await c.upload(picked(new File([new Uint8Array([1])], 'wide.png', { type: 'image/png' })));
    fixture.detectChanges();
    expect(q('fav-error')!.textContent).toContain('The mesh refused the file: the icon must be square (this one is 32 x 16).');
    expect(q('fav-default')).not.toBeNull();
  });

  it('resets to the platform default only on the second click', async () => {
    bff.faviconGet.and.resolveTo(png());
    await start('example.org');
    await c.reset();
    fixture.detectChanges();
    expect(bff.faviconClear).not.toHaveBeenCalled();
    expect(q('fav-reset')!.textContent).toContain('Click again');
    await c.reset();
    fixture.detectChanges();
    expect(bff.faviconClear).toHaveBeenCalledOnceWith('example.org');
    expect(q('fav-default')).not.toBeNull();
    expect(q('fav-notice')!.textContent).toContain('platform default');
  });
});
