import { TestBed } from '@angular/core/testing';
import { ArgoApp, BffService, LivePageEntry, PublicPage } from '../bff.service';
import { PageSourcesComponent, buildRows, hostShellApp } from './page-sources.component';

const stat = (slug: string, title = slug): PublicPage => ({ slug, title, html: '<p>s</p>' });
const live = (slug: string, title = slug): LivePageEntry => ({
  slug, title, audience: 'public', html: '<p>l</p>', entry: null, module: 'wiki',
});
const app = (name: string, revision = 'abcdef0123456789'): ArgoApp => ({
  name, project: 'p', namespace: 'argocd', syncStatus: 'Synced', health: 'Healthy', revision,
});

describe('buildRows', () => {
  it('static wins on a shared address unless live was chosen', () => {
    expect(buildRows([stat('about')], [live('about')], {})[0]).toEqual(
      jasmine.objectContaining({ slug: 'about', both: true, showing: 'static' }));
    expect(buildRows([stat('about')], [live('about')], { about: 'live' })[0].showing).toBe('live');
  });

  it('lists a live-only page as live with nothing to choose', () => {
    const r = buildRows([stat('about')], [live('wiki')], {});
    expect(r.map((x) => [x.slug, x.showing, x.both])).toEqual([['about', 'static', false], ['wiki', 'live', false]]);
  });

  it('ignores an unknown stored value', () => {
    expect(buildRows([stat('about')], [live('about')], { about: 'both' })[0].showing).toBe('static');
  });
});

describe('hostShellApp', () => {
  it('finds the host shell application by name, or none', () => {
    expect(hostShellApp([app('login-ui'), app('hugmesh-host-shell')])?.name).toBe('hugmesh-host-shell');
    expect(hostShellApp([app('login-ui')])).toBeNull();
  });
});

describe('PageSourcesComponent', () => {
  function make(opts: { argo?: 'off' | 'throws' | ArgoApp[]; pages?: LivePageEntry[]; prefer?: Record<string, string> }) {
    const bff = jasmine.createSpyObj<BffService>('BffService', [
      'livePages', 'choosePageSource', 'resetPageSource', 'argoApplications']);
    bff.livePages.and.resolveTo({ pages: opts.pages ?? [live('about', 'Live about')], prefer: opts.prefer ?? {} });
    bff.choosePageSource.and.resolveTo();
    bff.resetPageSource.and.resolveTo();
    if (opts.argo === 'throws') bff.argoApplications.and.rejectWith(new Error('x'));
    else if (opts.argo === 'off' || !opts.argo) bff.argoApplications.and.resolveTo({ items: [], unavailable: true });
    else bff.argoApplications.and.resolveTo({ items: opts.argo, unavailable: false });
    TestBed.configureTestingModule({ providers: [{ provide: BffService, useValue: bff }] });
    const f = TestBed.createComponent(PageSourcesComponent);
    f.componentRef.setInput('statics', [stat('about', 'Static about')]);
    f.detectChanges();
    return { f, bff, el: f.nativeElement as HTMLElement };
  }
  const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
    await f.whenStable(); f.detectChanges();
  };

  it('shows both copies and the deployed revision when ArgoCD runs', async () => {
    const { f, el } = make({ argo: [app('hugmesh-host-shell')] });
    await settle(f);
    expect(el.querySelector('[data-testid="ps-row-about"]')?.textContent).toContain('Static about');
    expect(el.querySelector('[data-testid="ps-row-about"]')?.textContent).toContain('Live about');
    expect(el.querySelector('[data-testid="ps-argo"]')?.textContent).toContain('abcdef01');
  });

  it('says plainly that the revision is unknown when ArgoCD is not running', async () => {
    const { f, el } = make({ argo: 'off' });
    await settle(f);
    expect(el.querySelector('[data-testid="ps-argo"]')?.textContent).toContain('not running');
  });

  it('treats an ArgoCD error the same as not running', async () => {
    const { f, el } = make({ argo: 'throws' });
    await settle(f);
    expect(el.querySelector('[data-testid="ps-argo"]')?.textContent).toContain('not running');
  });

  it('choosing live saves it and choosing static clears it', async () => {
    const { f, bff } = make({});
    await settle(f);
    const c = f.componentInstance;
    await c.choose(c.rows()[0], 'live');
    expect(bff.choosePageSource).toHaveBeenCalledWith('about', 'live');
    expect(c.rows()[0].showing).toBe('live');
    await c.choose(c.rows()[0], 'static');
    expect(bff.resetPageSource).toHaveBeenCalledWith('about');
    expect(c.rows()[0].showing).toBe('static');
  });

  it('reports a refused change and leaves the choice alone', async () => {
    const { f, bff } = make({});
    bff.choosePageSource.and.rejectWith(new Error('forbidden'));
    await settle(f);
    const c = f.componentInstance;
    await c.choose(c.rows()[0], 'live');
    expect(c.rows()[0].showing).toBe('static');
    expect(c.outcome()?.kind).toBe('alert');
  });

  it('does nothing for a row with only one copy', async () => {
    const { f, bff } = make({ pages: [live('wiki')] });
    await settle(f);
    const c = f.componentInstance;
    const row = c.rows().find((r) => r.slug === 'wiki')!;
    await c.choose(row, 'static');
    expect(bff.resetPageSource).not.toHaveBeenCalled();
  });

  it('a failed live read says static pages are unaffected', async () => {
    const { f, bff, el } = make({});
    bff.livePages.and.rejectWith(new Error('down'));
    f.componentInstance.ngOnInit();
    await settle(f);
    await settle(f);
    expect(el.textContent).toContain('Static pages are unaffected');
  });
});
