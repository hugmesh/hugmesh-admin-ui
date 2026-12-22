import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShellOptionsEditorComponent } from './shell-options-editor.component';
import { BffService, ShellOptionsView } from '../bff.service';

const VIEW: ShellOptionsView = {
  domain: 'a.example', publicGreeter: false, menuPlacement: 'top', mode: 'pull-request',
  menuPlacements: ['top', 'left', 'right', 'bottom'],
};

describe('ShellOptionsEditorComponent', () => {
  let fixture: ComponentFixture<ShellOptionsEditorComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const flush = async () => { await fixture.whenStable(); fixture.detectChanges(); };

  beforeEach(async () => {
    bff = jasmine.createSpyObj<BffService>('BffService', ['listDomains', 'shellOptions', 'proposeShellOptions']);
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
    expect(bff.proposeShellOptions).toHaveBeenCalledWith('a.example', true, 'left');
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
});
