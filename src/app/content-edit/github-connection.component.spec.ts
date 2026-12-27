import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  GitHubConnectionComponent, answer, connectionState, orgOf, pullsLink, tokenPolicyLink,
} from './github-connection.component';
import { BffService, ContentEditorsCheck, ContentEditorsRepoCheck } from '../bff.service';

const repo = (over: Partial<ContentEditorsRepoCheck>): ContentEditorsRepoCheck => ({
  use: 'pages', repo: 'acme/pages', checked: true, read: true, push: true, pullRequests: true, ok: true, problem: '',
  ...over,
});

const GOOD: ContentEditorsCheck = {
  mode: 'pull-request', domain: 'a.example', ok: true,
  credential: { present: true, source: 'secret', problem: '' },
  repos: [repo({}), repo({ use: 'settings', repo: 'acme/settings' })],
};

const REFUSED: ContentEditorsCheck = {
  mode: 'pull-request', domain: 'a.example', ok: false,
  credential: { present: true, source: 'file', problem: '' },
  repos: [
    repo({ read: false, push: null, pullRequests: false, ok: false,
      problem: 'GitHub cannot find acme/pages with this access token. Check the repository name, and that the repository is selected for the token.' }),
    repo({ use: 'settings', repo: 'acme/settings' }),
  ],
};

const OFF: ContentEditorsCheck = {
  mode: 'none', ok: false, credential: { present: false, source: 'none', problem: '' },
  repos: [
    repo({ repo: '', checked: false, read: false, push: null, pullRequests: false, ok: false, problem: 'No pages repository is set.' }),
    repo({ use: 'settings', repo: '', checked: false, read: false, push: null, pullRequests: false, ok: false,
      problem: 'No settings repository is set, so app settings cannot be proposed from the web.' }),
  ],
};

describe('GitHub connection helpers', () => {
  it('calls it connected only in pull-request mode with every check passing', () => {
    expect(connectionState(GOOD)).toBe('connected');
    expect(connectionState(REFUSED)).toBe('problem');
    expect(connectionState({ ...GOOD, mode: 'local-folder', ok: false })).toBe('local');
    expect(connectionState(OFF)).toBe('off');
  });

  it('takes the organisation from the first owner/name repository, even a per-domain one', () => {
    expect(orgOf(GOOD)).toBe('acme');
    expect(orgOf({ ...OFF, repos: [repo({ repo: '' }), repo({ repo: 'acme/pages-{domain}' })] })).toBe('acme');
    expect(orgOf(OFF)).toBeNull();
  });

  it('links pull requests and the token policy only for well-formed names', () => {
    expect(pullsLink('acme/pages')).toBe('https://github.com/acme/pages/pulls');
    expect(pullsLink('acme/pages-{domain}')).toBeNull();
    expect(pullsLink('javascript:alert(1)/x')).toBeNull();
    expect(tokenPolicyLink('acme')).toBe('https://github.com/organizations/acme/settings/personal-access-tokens');
    expect(tokenPolicyLink('bad/owner')).toBeNull();
  });

  it('says Not checked, Yes, No, or that GitHub did not say', () => {
    expect(answer(repo({ checked: false }), 'read')).toBe('Not checked');
    expect(answer(repo({}), 'push')).toBe('Yes');
    expect(answer(repo({ pullRequests: false }), 'pullRequests')).toBe('No');
    expect(answer(repo({ push: null }), 'push')).toBe('GitHub did not say');
  });
});

describe('GitHubConnectionComponent', () => {
  let fixture: ComponentFixture<GitHubConnectionComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const flush = async () => { await fixture.whenStable(); fixture.detectChanges(); };

  async function make(result: ContentEditorsCheck | Error, domains: string[] = ['a.example', 'b.example']): Promise<void> {
    bff = jasmine.createSpyObj<BffService>('BffService', ['listDomains', 'contentEditorsCheck']);
    bff.listDomains.and.resolveTo(domains.map((d) => ({ clusterDomain: d }) as never));
    if (result instanceof Error) bff.contentEditorsCheck.and.rejectWith(result);
    else bff.contentEditorsCheck.and.resolveTo(result);
    await TestBed.configureTestingModule({
      imports: [GitHubConnectionComponent], providers: [{ provide: BffService, useValue: bff }],
    }).compileComponents();
    fixture = TestBed.createComponent(GitHubConnectionComponent);
    fixture.detectChanges();
    await flush(); await flush();
  }

  it('shows a working connection: org, mode, token source and each repository', async () => {
    await make(GOOD);
    expect(bff.contentEditorsCheck).toHaveBeenCalledWith('a.example');
    expect(q('gh-state')!.textContent).toContain('Connected.');
    expect(q('gh-org')!.textContent).toContain('acme');
    expect(q('gh-mode')!.textContent).toContain('Pull requests on GitHub');
    expect(q('gh-token')!.textContent).toContain('admin-bff-contentedit-token');
    expect(q('gh-repo-pages')!.textContent).toContain('acme/pages');
    expect(q('gh-repo-settings')!.textContent).toContain('acme/settings');
    expect((q('gh-pulls-pages') as HTMLAnchorElement).href).toBe('https://github.com/acme/pages/pulls');
    expect((q('gh-policy') as HTMLAnchorElement).href).toContain('/organizations/acme/settings/personal-access-tokens');
  });

  it('shows the plain reason for a repository the token cannot reach', async () => {
    await make(REFUSED);
    expect(q('gh-state')!.textContent).toContain('Not working.');
    expect(q('gh-problem-pages')!.textContent).toContain('selected for the token');
    expect(q('gh-problem-settings')).toBeNull();
    expect(q('gh-token')!.textContent).toContain('token file');
  });

  it('says editing is off when no mode is set, and still explains the token', async () => {
    await make(OFF);
    expect(q('gh-state')!.textContent).toContain('Not connected.');
    expect(q('gh-org')!.textContent).toContain('None set');
    expect(q('gh-token')!.textContent).toContain('Not set.');
    expect(q('gh-problem-pages')!.textContent).toContain('No pages repository is set.');
    expect(q('gh-pulls-pages')).toBeNull();
    expect(q('gh-guide')!.textContent).toContain('Contents, read and write');
    expect(q('gh-guide')!.textContent).toContain('Pull requests, read and write');
  });

  it('never shows the token value, only whether it is present', async () => {
    await make(GOOD);
    expect(fixture.nativeElement.textContent).not.toContain('ghp_');
    expect(fixture.nativeElement.textContent).not.toContain('github_pat_');
  });

  it('checks again for another domain', async () => {
    await make(GOOD);
    const sel = q('gh-domain') as HTMLSelectElement;
    sel.value = 'b.example';
    sel.dispatchEvent(new Event('change'));
    await flush();
    expect(bff.contentEditorsCheck).toHaveBeenCalledWith('b.example');
  });

  it('runs the check without a domain when there are none', async () => {
    await make(OFF, []);
    expect(bff.contentEditorsCheck).toHaveBeenCalledWith(undefined);
    expect(q('gh-domain')).toBeNull();
  });

  it('says why when the check itself fails', async () => {
    await make(new Error('HTTP 503'));
    expect(q('gh-error')!.getAttribute('role')).toBe('alert');
    expect(q('gh-error')!.textContent).toContain('HTTP 503');
    expect(q('gh-state')).toBeNull();
    expect(q('gh-guide')).toBeTruthy();
  });

  it('runs again on Check again', async () => {
    await make(GOOD);
    q('gh-recheck')!.click();
    await flush();
    expect(bff.contentEditorsCheck).toHaveBeenCalledTimes(2);
  });
});
