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

  it('opens in the visual editor with the page body rendered, not as source', async () => {
    expect(q('pp-visual')!.innerHTML).toContain('<p>hi</p>');
    expect(q('pp-html')).toBeNull();
  });

  it('typing in the visual editor updates the body, cleaned to the allowed tags', async () => {
    const v = q('pp-visual')!;
    v.innerHTML = '<p>new <b>bold</b><script>x()</script></p>';
    v.dispatchEvent(new Event('input'));
    await flush();
    expect(fixture.componentInstance.current()!.html).toBe('<p>new <strong>bold</strong></p>');
  });

  it('the toolbar link refuses an unsafe address in words, without a dialog', async () => {
    fixture.componentInstance.linkUrl.set('javascript:alert(1)');
    q('pp-tool-link')!.click(); await flush();
    expect(q('pp-outcome')!.getAttribute('role')).toBe('alert');
    expect(q('pp-outcome')!.textContent).toContain('https://');
  });

  it('Markdown mode starts from the page, edits it, and the visual view shows the result', async () => {
    q('pp-mode-markdown')!.click(); await flush();
    expect((q('pp-md') as HTMLTextAreaElement).value).toBe('hi');
    const ta = q('pp-md') as HTMLTextAreaElement;
    ta.value = '# Hello\n\n- a\n- b\n\n<script>x</script>';
    ta.dispatchEvent(new Event('input')); await flush();
    expect(fixture.componentInstance.current()!.html).toContain('<h1>Hello</h1>');
    expect(fixture.componentInstance.current()!.html).not.toContain('<script');
    q('pp-mode-visual')!.click(); await flush(); await flush();
    expect(q('pp-visual')!.innerHTML).toContain('<li>a</li>');
  });

  it('HTML mode shows the source and leaving it removes markup that is not allowed', async () => {
    q('pp-mode-html')!.click(); await flush();
    const ta = q('pp-html') as HTMLTextAreaElement;
    ta.value = '<p onclick="x()">ok</p><iframe src="//e"></iframe>';
    ta.dispatchEvent(new Event('input')); await flush();
    q('pp-mode-visual')!.click(); await flush();
    expect(fixture.componentInstance.current()!.html).toBe('<p>ok</p>');
  });

  it('sets who can open a page, sends it, and cleans the body on save', async () => {
    const sel = q('pp-audience') as HTMLSelectElement;
    sel.value = 'admin'; sel.dispatchEvent(new Event('change')); await flush();
    fixture.componentInstance.edit('html', '<p>x</p><script>bad()</script>');
    bff.proposeDomainPages.and.resolveTo({ applied: false, mode: 'pull-request', reference: 'r' });
    q('pp-save')!.click(); await flush();
    const sent = bff.proposeDomainPages.calls.mostRecent().args[1];
    expect(sent[0].audience).toBe('admin');
    expect(sent[0].html).toBe('<p>x</p>');
  });

  it('the Bold and Bullets buttons format the selected text', async () => {
    const v = q('pp-visual')!;
    v.focus();
    const range = document.createRange();
    range.selectNodeContents(v.querySelector('p')!);
    const sel = window.getSelection()!;
    sel.removeAllRanges(); sel.addRange(range);
    q('pp-tool-bold')!.click(); await flush();
    expect(fixture.componentInstance.current()!.html).toContain('<strong>hi</strong>');
    q('pp-tool-ul')!.click(); await flush();
    expect(fixture.componentInstance.current()!.html).toContain('<li>');
  });
});
