import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppSettingsEditorComponent } from './app-settings-editor.component';
import { AppAttributesView, BffService } from '../bff.service';

const TUWUNEL: AppAttributesView = {
  app: 'tuwunel', domain: 'a.example', mode: 'pull-request',
  schema: { attributes: [{ key: 'allow_federation', label: 'Allow federation', type: 'bool', default: false }] },
  values: { allow_federation: false }, changed: {},
};
const GAMES: AppAttributesView = {
  app: 'games', domain: 'a.example', mode: 'pull-request',
  schema: { note: 'Nothing to configure here.', attributes: [] }, values: {}, changed: {},
};

describe('AppSettingsEditorComponent', () => {
  let fixture: ComponentFixture<AppSettingsEditorComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const flush = async () => { await fixture.whenStable(); fixture.detectChanges(); };

  beforeEach(async () => {
    bff = jasmine.createSpyObj<BffService>('BffService', ['listDomains', 'appAttributes', 'proposeAppAttributes']);
    bff.listDomains.and.resolveTo([{ clusterDomain: 'a.example' } as never]);
    bff.appAttributes.and.callFake(async (app: string) => (app === 'games' ? GAMES : { ...TUWUNEL, app }));
    await TestBed.configureTestingModule({ imports: [AppSettingsEditorComponent], providers: [{ provide: BffService, useValue: bff }] }).compileComponents();
    fixture = TestBed.createComponent(AppSettingsEditorComponent);
    fixture.detectChanges();
    await flush(); await flush();
  });

  it('shows the declared settings of the first app', () => {
    expect(bff.appAttributes).toHaveBeenCalledWith('akkoma', 'a.example');
    expect(q('as-allow_federation')).toBeTruthy();
  });

  it('says so plainly for an app with no editable settings', async () => {
    await fixture.componentInstance.pick('app', 'games'); await flush();
    expect(q('as-none')!.textContent).toContain('Nothing to configure');
    expect(q('as-save')).toBeNull();
  });

  it('offers the home app and the shell, which every domain has', async () => {
    const offered = Array.from((q('as-app') as HTMLSelectElement).options).map((o) => o.value);
    expect(offered).toContain('home');
    expect(offered).toContain('shell');
    await fixture.componentInstance.pick('app', 'shell'); await flush();
    expect(bff.appAttributes).toHaveBeenCalledWith('shell', 'a.example');
  });

  it('proposes the edited values and reports the pull request', async () => {
    fixture.componentInstance.set('allow_federation', true);
    bff.proposeAppAttributes.and.resolveTo({ applied: false, mode: 'pull-request', reference: 'https://example.test/pr/2' });
    q('as-save')!.click(); await flush();
    expect(bff.proposeAppAttributes).toHaveBeenCalledWith('akkoma', 'a.example', { allow_federation: true });
    expect(q('as-outcome')!.textContent).toContain('pull request');
  });

  it('shows a refusal inline', async () => {
    bff.proposeAppAttributes.and.rejectWith(new Error('admin_email is not in the expected form'));
    q('as-save')!.click(); await flush();
    expect(q('as-outcome')!.getAttribute('role')).toBe('alert');
  });
});
