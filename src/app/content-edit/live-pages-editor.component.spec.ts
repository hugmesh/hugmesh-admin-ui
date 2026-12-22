import { TestBed } from '@angular/core/testing';
import { AuthoredPageView, AuthoredRevision, BffService } from '../bff.service';
import { LIVE_HTML_MAX, LIVE_MAX_PAGES, LivePagesEditorComponent, draftProblem } from './live-pages-editor.component';

const page = (slug: string, version = 1): AuthoredPageView => ({
  slug, title: 'T ' + slug, audience: 'public', html: '<p>x</p>', version, updatedBy: 'u', updatedAt: null,
});
const rev = (slug: string, version: number): AuthoredRevision => ({
  slug, version, title: 'R' + version, audience: 'public', html: '<p>r</p>', updatedBy: 'u', updatedAt: null,
});

describe('draftProblem', () => {
  it('accepts a good draft and names each limit', () => {
    expect(draftProblem('about', 'About', '<p>x</p>', 0, true)).toBeNull();
    expect(draftProblem('About Us', 'About', 'x', 0, true)).toContain('address');
    expect(draftProblem('about', '  ', 'x', 0, true)).toContain('title');
    expect(draftProblem('about', 'x'.repeat(61), 'x', 0, true)).toContain('title');
    expect(draftProblem('about', 'A', 'x'.repeat(LIVE_HTML_MAX + 1), 0, true)).toContain('KiB');
  });
  it('refuses a thirteenth new page but lets an existing one be edited', () => {
    expect(draftProblem('new', 'N', 'x', LIVE_MAX_PAGES, true)).toContain('at most');
    expect(draftProblem('old', 'O', 'x', LIVE_MAX_PAGES, false)).toBeNull();
  });
});

describe('LivePagesEditorComponent', () => {
  function make(opts: { pages?: AuthoredPageView[]; fail?: boolean } = {}) {
    const bff = jasmine.createSpyObj<BffService>('BffService', [
      'authoredPages', 'saveAuthoredPage', 'deleteAuthoredPage', 'authoredHistory', 'rollbackAuthoredPage']);
    if (opts.fail) bff.authoredPages.and.rejectWith(new Error('404'));
    else bff.authoredPages.and.resolveTo(opts.pages ?? [page('about', 2)]);
    bff.authoredHistory.and.resolveTo([rev('about', 2), rev('about', 1)]);
    bff.saveAuthoredPage.and.callFake(async (slug, b) => ({ ...page(slug, 3), title: b.title, html: b.html }));
    bff.deleteAuthoredPage.and.resolveTo();
    bff.rollbackAuthoredPage.and.resolveTo(page('about', 4));
    TestBed.configureTestingModule({ providers: [{ provide: BffService, useValue: bff }] });
    const f = TestBed.createComponent(LivePagesEditorComponent);
    f.detectChanges();
    return { f, bff, c: f.componentInstance, el: f.nativeElement as HTMLElement };
  }
  const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => {
    await f.whenStable(); f.detectChanges();
  };

  it('says live pages are unavailable when the endpoint is not deployed, without breaking the page', async () => {
    const { f, el } = make({ fail: true });
    await settle(f);
    expect(el.textContent).toContain('not available');
  });

  it('lists the domain pages and opens one with its history', async () => {
    const { f, c, el } = make();
    await settle(f);
    expect(el.querySelector('[data-testid="le-open-about"]')).not.toBeNull();
    await c.open(c.pages()[0]);
    f.detectChanges();
    expect(c.isNew()).toBeFalse();
    expect(c.slug()).toBe('about');
    expect(el.querySelectorAll('[data-testid="le-history"] li').length).toBe(2);
  });

  it('saves a new page through the allow-list sanitizer, so a script never reaches the store', async () => {
    const { f, c, bff } = make({ pages: [] });
    await settle(f);
    c.slug.set('news'); c.title.set('News'); c.html.set('<p>hi</p><script>alert(1)</script>');
    await c.save();
    const sent = bff.saveAuthoredPage.calls.mostRecent().args[1];
    expect(sent.html).not.toContain('<script');
    expect(sent.html).toContain('hi');
    expect(c.outcome()?.kind).toBe('status');
  });

  it('does not call the server for an invalid draft', async () => {
    const { f, c, bff } = make({ pages: [] });
    await settle(f);
    c.slug.set('Bad Slug'); c.title.set('T'); c.html.set('x');
    await c.save();
    expect(bff.saveAuthoredPage).not.toHaveBeenCalled();
  });

  it('shows a refused save and keeps the draft', async () => {
    const { f, c, bff } = make({ pages: [] });
    bff.saveAuthoredPage.and.rejectWith(new Error('forbidden'));
    await settle(f);
    c.slug.set('news'); c.title.set('News'); c.html.set('<p>x</p>');
    await c.save();
    expect(c.outcome()?.kind).toBe('alert');
    expect(c.title()).toBe('News');
  });

  it('restores a revision as a new one and deletes a page', async () => {
    const { f, c, bff } = make();
    await settle(f);
    await c.open(c.pages()[0]);
    await c.restore(rev('about', 1));
    expect(bff.rollbackAuthoredPage).toHaveBeenCalledWith('about', 1);
    expect(c.outcome()?.text).toContain('revision 4');
    await c.remove();
    expect(bff.deleteAuthoredPage).toHaveBeenCalledWith('about');
    expect(c.isNew()).toBeTrue();
  });
});
