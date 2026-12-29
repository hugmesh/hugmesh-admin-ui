import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShellOptionsEditorComponent } from './shell-options-editor.component';
import { BffService, ShellOptionsView } from '../bff.service';

const VIEW: ShellOptionsView = {
  domain: 'a.example', publicGreeter: false, menuPlacement: 'top', mode: 'pull-request',
  menuPlacements: ['top', 'left', 'right', 'bottom'],
  homeApp: 'profile', homeAppPlacements: ['profile', 'menu', 'hidden'],
};

describe('ShellOptionsEditorComponent', () => {
  let fixture: ComponentFixture<ShellOptionsEditorComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const flush = async () => { await fixture.whenStable(); fixture.detectChanges(); };

  beforeEach(async () => {
    bff = jasmine.createSpyObj<BffService>('BffService', ['listDomains', 'shellOptions', 'proposeShellOptions', 'homeSettings']);
    bff.homeSettings.and.resolveTo({ hostDomain: 'home.example', signInDomain: 'default', canChange: true });
    bff.listDomains.and.resolveTo([{ clusterDomain: 'a.example' } as never]);
    bff.shellOptions.and.resolveTo(VIEW);
    await TestBed.configureTestingModule({ imports: [ShellOptionsEditorComponent], providers: [{ provide: BffService, useValue: bff }] }).compileComponents();
    fixture = TestBed.createComponent(ShellOptionsEditorComponent);
    fixture.detectChanges();
    await flush(); await flush();
  });

  it('shows the four positions with the stored one chosen', () => {
    expect(bff.shellOptions).toHaveBeenCalledWith('a.example');
    for (const p of ['top', 'left', 'right', 'bottom']) expect(q('so-placement-' + p)).toBeTruthy();
    expect((q('so-placement-top') as HTMLInputElement).checked).toBeTrue();
  });

  it('proposes the chosen position and greeter and reports the pull request', async () => {
    (q('so-placement-left') as HTMLInputElement).click();
    (q('so-greeter') as HTMLInputElement).click();
    bff.proposeShellOptions.and.resolveTo({ applied: false, mode: 'pull-request', reference: 'https://example.test/pr/9' });
    q('so-save')!.click(); await flush();
    expect(bff.proposeShellOptions).toHaveBeenCalledWith('a.example', true, 'left', 'profile');
    expect(q('so-outcome')!.textContent).toContain('pull request');
  });

  it('shows a refusal inline as an alert', async () => {
    bff.proposeShellOptions.and.rejectWith(new Error('the menu position must be one of top, left, right, bottom'));
    q('so-save')!.click(); await flush();
    expect(q('so-outcome')!.getAttribute('role')).toBe('alert');
  });

  it('says what went wrong when the domain cannot be read', async () => {
    bff.shellOptions.and.rejectWith(new Error('HTTP 500'));
    await fixture.componentInstance.pickDomain('a.example'); await flush();
    expect(q('so-outcome')!.getAttribute('role')).toBe('alert');
    expect(q('so-save')).toBeNull();
  });

  it('shows the three home app places with the stored one chosen, and proposes the new one', async () => {
    for (const h of ['profile', 'menu', 'hidden']) expect(q('so-home-' + h)).toBeTruthy();
    expect((q('so-home-profile') as HTMLInputElement).checked).toBeTrue();
    (q('so-home-menu') as HTMLInputElement).click();
    bff.proposeShellOptions.and.resolveTo({ applied: false, mode: 'pull-request', reference: 'https://example.test/pr/10' });
    q('so-save')!.click(); await flush();
    expect(bff.proposeShellOptions).toHaveBeenCalledWith('a.example', false, 'top', 'menu');
  });

  it('says the home app answers on another domain', () => {
    expect(q('so-home-hint')!.textContent).toContain('home.example');
    expect(q('so-home-hint')!.textContent).toContain('not on this domain');
  });

  it('reads a stored "hidden", and treats a BFF without the field as the profile menu', async () => {
    bff.shellOptions.and.resolveTo({ ...VIEW, homeApp: 'hidden' });
    await fixture.componentInstance.pickDomain('a.example'); await flush();
    expect((q('so-home-hidden') as HTMLInputElement).checked).toBeTrue();
    const { homeApp: _h, homeAppPlacements: _p, ...older } = VIEW;
    bff.shellOptions.and.resolveTo(older);
    await fixture.componentInstance.pickDomain('a.example'); await flush();
    expect((q('so-home-profile') as HTMLInputElement).checked).toBeTrue();
  });

  it('still works when the home service does not answer', async () => {
    bff.homeSettings.and.rejectWith(new Error('HTTP 503'));
    fixture = TestBed.createComponent(ShellOptionsEditorComponent);
    fixture.detectChanges(); await flush(); await flush();
    expect(q('so-home-profile')).toBeTruthy();
    expect(q('so-home-hint')!.textContent).toContain('only where the home service is installed');
  });
});
