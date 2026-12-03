import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MemberDefaultsComponent } from './member-defaults.component';
import { BffService, MemberDefaults } from './bff.service';

const AVAILABLE = { forum: 'Forum', matrix: 'Matrix chat', mastodon: 'Social' };
const defaults = (roles: string[]): MemberDefaults => ({ domain: 'd', enabled: roles.length > 0, roles, available: AVAILABLE });

describe('MemberDefaultsComponent', () => {
  let fixture: ComponentFixture<MemberDefaultsComponent>;
  let bff: jasmine.SpyObj<BffService>;

  async function setup(initial: MemberDefaults | Error) {
    bff = jasmine.createSpyObj<BffService>('BffService', ['memberDefaults', 'setMemberDefaults', 'applyMemberDefaultsToExisting']);
    if (initial instanceof Error) bff.memberDefaults.and.rejectWith(initial);
    else bff.memberDefaults.and.resolveTo(initial);
    await TestBed.configureTestingModule({ imports: [MemberDefaultsComponent], providers: [{ provide: BffService, useValue: bff }] }).compileComponents();
    fixture = TestBed.createComponent(MemberDefaultsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const click = async (id: string) => { q(id)!.click(); await fixture.whenStable(); fixture.detectChanges(); };

  it('offers one checkbox per available service role, none ticked when the feature is off', async () => {
    await setup(defaults([]));
    expect(['forum', 'matrix', 'mastodon'].every((r) => !!q('md-role-' + r))).toBeTrue();
    expect((q('md-role-forum') as HTMLInputElement).checked).toBeFalse();
    expect((q('md-save') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('shows the saved roles ticked', async () => {
    await setup(defaults(['forum']));
    expect((q('md-role-forum') as HTMLInputElement).checked).toBeTrue();
    expect((q('md-role-matrix') as HTMLInputElement).checked).toBeFalse();
  });

  it('saves the ticked roles and says what new members will get', async () => {
    await setup(defaults([]));
    bff.setMemberDefaults.and.resolveTo(defaults(['forum', 'matrix']));
    await click('md-role-forum');
    await click('md-role-matrix');
    await click('md-save');
    expect(bff.setMemberDefaults).toHaveBeenCalledOnceWith(['forum', 'matrix']);
    expect(q('md-outcome')!.getAttribute('role')).toBe('status');
    expect(q('md-outcome')!.textContent).toContain('forum, matrix');
  });

  it('saying "none" is explicit when everything is unticked and saved', async () => {
    await setup(defaults(['forum']));
    bff.setMemberDefaults.and.resolveTo(defaults([]));
    await click('md-role-forum');
    await click('md-save');
    expect(q('md-outcome')!.textContent).toContain('no service roles');
  });

  it('a failed save is an alert and keeps the ticks', async () => {
    await setup(defaults([]));
    bff.setMemberDefaults.and.rejectWith(new Error('Could not save the new-member defaults (HTTP 403).'));
    await click('md-role-forum');
    await click('md-save');
    expect(q('md-outcome')!.getAttribute('role')).toBe('alert');
    expect((q('md-role-forum') as HTMLInputElement).checked).toBeTrue();
  });

  it('a load failure shows an alert and no form', async () => {
    await setup(new Error('Could not load the new-member defaults (HTTP 500).'));
    expect(q('member-defaults-load-error')).not.toBeNull();
    expect(q('md-save')).toBeNull();
  });

  it('previews existing members first and only then offers to apply', async () => {
    await setup(defaults(['forum']));
    expect(q('md-apply')).toBeNull();
    bff.applyMemberDefaultsToExisting.and.resolveTo({ wouldChange: 3, applied: 0, roles: ['forum'] });
    await click('md-preview');
    expect(bff.applyMemberDefaultsToExisting).toHaveBeenCalledOnceWith(true);
    expect(q('md-preview-result')!.textContent).toContain('3 existing members');
    bff.applyMemberDefaultsToExisting.and.resolveTo({ wouldChange: 3, applied: 3, roles: ['forum'] });
    await click('md-apply');
    expect(bff.applyMemberDefaultsToExisting).toHaveBeenCalledWith(false);
    expect(q('md-outcome')!.textContent).toContain('3 existing members received');
  });

  it('cannot preview with unsaved changes or with nothing selected', async () => {
    await setup(defaults([]));
    expect((q('md-preview') as HTMLButtonElement).disabled).toBeTrue();
    await click('md-role-forum');
    expect((q('md-preview') as HTMLButtonElement).disabled).toBeTrue();
  });
});
