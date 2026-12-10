import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PublicPagesEditorComponent } from './public-pages-editor.component';
import { BffService, DomainPagesView } from '../bff.service';

const VIEW: DomainPagesView = {
  domain: 'a.example', mode: 'pull-request',
  pages: [{ slug: 'about', title: 'About', html: '<p>hi</p>' }],
  limits: { maxPages: 12, titleMax: 60, htmlMax: 65536 },
};

describe('PublicPagesEditorComponent', () => {
  let fixture: ComponentFixture<PublicPagesEditorComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const flush = async () => { await fixture.whenStable(); fixture.detectChanges(); };

  beforeEach(async () => {
    bff = jasmine.createSpyObj<BffService>('BffService', ['listDomains', 'domainPages', 'proposeDomainPages']);
    bff.listDomains.and.resolveTo([{ clusterDomain: 'a.example' } as never]);
    bff.domainPages.and.resolveTo(VIEW);
    await TestBed.configureTestingModule({ imports: [PublicPagesEditorComponent], providers: [{ provide: BffService, useValue: bff }] }).compileComponents();
    fixture = TestBed.createComponent(PublicPagesEditorComponent);
    fixture.detectChanges();
    await flush(); await flush();
  });

  it('loads the first domain\'s pages and shows the preview sandboxed', () => {
    expect(bff.domainPages).toHaveBeenCalledWith('a.example');
    expect((q('pp-title') as HTMLInputElement).value).toBe('About');
    expect(q('pp-preview')!.getAttribute('sandbox')).toBe('');
    expect(q('pp-mode')!.textContent).toContain('pull-request');
  });

  it('refuses to save a bad address and says why', async () => {
    fixture.componentInstance.edit('slug', 'Bad Slug');
    await flush();
    expect(q('pp-problems')!.textContent).toContain('lowercase');
    expect((q('pp-save') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('adds a page, then proposes and reports the pull request', async () => {
    q('pp-add')!.click(); await flush();
    expect(fixture.componentInstance.pages().length).toBe(2);
    bff.proposeDomainPages.and.resolveTo({ applied: false, mode: 'pull-request', reference: 'https://example.test/pr/1' });
    q('pp-save')!.click(); await flush();
    expect(bff.proposeDomainPages).toHaveBeenCalled();
    expect(q('pp-outcome')!.textContent).toContain('pull request');
    expect(q('pp-outcome')!.textContent).toContain('Nothing is live');
  });

  it('shows the BFF refusal inline as an alert', async () => {
    bff.proposeDomainPages.and.rejectWith(new Error('not set up'));
    q('pp-save')!.click(); await flush();
    expect(q('pp-outcome')!.getAttribute('role')).toBe('alert');
    expect(q('pp-outcome')!.textContent).toContain('not set up');
  });

  it('removes and reorders pages', async () => {
    q('pp-add')!.click(); await flush();
    fixture.componentInstance.move(1, -1);
    expect(fixture.componentInstance.pages()[0].slug).toBe('page-2');
    fixture.componentInstance.remove(0);
    expect(fixture.componentInstance.pages().map((p) => p.slug)).toEqual(['about']);
  });
});
