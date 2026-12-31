import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AT_ONCE, DiscordInviteComponent, usernameFrom } from './discord-invite.component';
import { BffHttpError } from './mfa/step-up-error';
import { BffService, DiscordInvited } from './bff.service';

const NIN = '111111111111111111', FAR = '222222222222222222';
const invited = (over: Partial<DiscordInvited> = {}): DiscordInvited =>
  ({ id: NIN, name: 'Nin', username: 'nin', roles: ['MATRIX'], joined: false, messaged: false, invitedAt: '2026-12-31T00:00:00Z', ...over });

describe('DiscordInviteComponent', () => {
  let fixture: ComponentFixture<DiscordInviteComponent>;
  let bff: jasmine.SpyObj<BffService>;

  const settle = async () => {
    for (let i = 0; i < 3; i++) { await new Promise((done) => setTimeout(done)); fixture.detectChanges(); }
  };
  const q = <T extends HTMLElement>(id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as T;
  const click = async (id: string) => { q(id).click(); fixture.detectChanges(); await settle(); };

  async function setup(have: DiscordInvited[] = []) {
    bff = jasmine.createSpyObj<BffService>('BffService', ['memberGrantableRoles', 'discordPeople', 'discordPerson', 'discordInvited',
      'prepareDiscordPeople', 'writeToDiscordPerson', 'withdrawDiscordPerson']);
    bff.memberGrantableRoles.and.resolveTo(['USER', 'MATRIX', 'MOD']);
    bff.discordInvited.and.resolveTo(have);
    bff.discordPeople.and.resolveTo([{ id: NIN, name: 'Nin', username: '_nin.x_' }, { id: '3', name: 'Rowan', username: 'rowan' }]);
    await TestBed.configureTestingModule({ imports: [DiscordInviteComponent], providers: [{ provide: BffService, useValue: bff }] }).compileComponents();
    fixture = TestBed.createComponent(DiscordInviteComponent);
    fixture.componentRef.setInput('servers', [{ id: '11', name: 'Cafe', open: false, present: true, channels: [] }]);
    fixture.detectChanges();
    await settle();
  }

  it('prepares the chosen people with their roles, and writes to nobody', async () => {
    await setup();
    await click(`di-pick-${NIN}`);
    expect(q<HTMLInputElement>(`di-username-${NIN}`).value).toBe('nin-x');
    await click('di-role-MATRIX');
    expect(q('di-role-USER')).toBeNull();
    bff.prepareDiscordPeople.and.resolveTo([{ id: NIN, name: 'Nin', username: 'nin-x', error: null }]);
    bff.discordInvited.and.resolveTo([invited()]);
    await click('di-prepare');
    expect(bff.prepareDiscordPeople).toHaveBeenCalledOnceWith([{ id: NIN, username: 'nin-x' }], ['MATRIX']);
    expect(q('di-outcome').textContent).toContain('1 account is ready. Nobody was written to.');
    expect(q('di-chosen')).toBeNull();
    expect(q<HTMLInputElement>(`di-pick-${NIN}`).disabled).toBeTrue();
    expect(q(`di-invited-${NIN}`).textContent).toContain('not told yet');
    expect(bff.writeToDiscordPerson).not.toHaveBeenCalled();
  });

  it('keeps those that did not work, with the reason and an editable name', async () => {
    await setup();
    await click(`di-pick-${NIN}`);
    await click('di-pick-3');
    bff.prepareDiscordPeople.and.resolveTo([{ id: NIN, name: 'Nin', username: 'nin-x', error: null }, { id: '3', name: 'Rowan', username: 'rowan', error: 'taken' }]);
    await click('di-prepare');
    expect(q(`di-username-${NIN}`)).toBeNull();
    expect(q('di-problem-3').textContent).toContain('taken');
    expect(q('di-username-3').getAttribute('aria-invalid')).toBe('true');
  });

  it('asks for the confirmation and then goes on', async () => {
    await setup();
    await click(`di-pick-${NIN}`);
    bff.prepareDiscordPeople.and.rejectWith(new BffHttpError('member creation requires step-up', 403, 'X-MemberCreate-StepUp'));
    await click('di-prepare');
    expect(fixture.nativeElement.querySelector('hug-mfa-step-up-dialog')).toBeTruthy();
    expect(q('di-outcome')).toBeNull();
    bff.prepareDiscordPeople.and.resolveTo([{ id: NIN, name: 'Nin', username: 'nin-x', error: null }]);
    await fixture.componentInstance.confirmed();
    await settle();
    expect(q('di-outcome').textContent).toContain('ready');
  });

  it('adds somebody by their Discord id only', async () => {
    await setup();
    const add = async (v: string) => { const i = q<HTMLInputElement>('di-other'); i.value = v; i.dispatchEvent(new Event('input')); fixture.detectChanges(); await click('di-add'); };
    await add('nin');
    expect(bff.discordPerson).not.toHaveBeenCalled();
    expect(q('di-outcome').getAttribute('role')).toBe('alert');
    bff.discordPerson.and.resolveTo({ id: FAR, name: 'Far', username: 'far' });
    await add(FAR);
    expect(q<HTMLInputElement>(`di-username-${FAR}`).value).toBe('far');
  });

  it('writes to one person after showing the text, and offers no second message', async () => {
    await setup([invited()]);
    await click(`di-write-${NIN}`);
    expect(bff.writeToDiscordPerson).not.toHaveBeenCalled();
    expect(q<HTMLTextAreaElement>('di-text').value).toContain('/bff/oauth/discord/start');
    bff.writeToDiscordPerson.and.resolveTo();
    bff.discordInvited.and.resolveTo([invited({ messaged: true })]);
    await click('di-send');
    expect(bff.writeToDiscordPerson.calls.mostRecent().args[0]).toBe(NIN);
    expect(q('di-outcome').textContent).toContain('Sent to Nin.');
    expect(q(`di-write-${NIN}`)).toBeNull();
  });

  it('sends no link from an address without Discord sign-in', async () => {
    await setup([invited()]);
    fixture.componentRef.setInput('signIn', false); fixture.detectChanges();
    expect(q<HTMLButtonElement>(`di-write-${NIN}`).disabled).toBeTrue();
    expect(q<HTMLButtonElement>(`di-copy-${NIN}`).disabled).toBeTrue();
    expect(q('di-no-signin')).toBeTruthy();
  });

  it('takes an invitation back after asking, and never one that was used', async () => {
    await setup([invited(), invited({ id: FAR, name: 'Far', joined: true })]);
    expect(q(`di-remove-${FAR}`)).toBeNull();
    await click(`di-remove-${NIN}`);
    expect(bff.withdrawDiscordPerson).not.toHaveBeenCalled();
    bff.withdrawDiscordPerson.and.resolveTo();
    bff.discordInvited.and.resolveTo([]);
    await click(`di-remove-yes-${NIN}`);
    expect(bff.withdrawDiscordPerson).toHaveBeenCalledOnceWith(NIN);
    expect(q('di-none')).toBeTruthy();
  });

  it('makes the username the server would, and stops at what fits in one go', async () => {
    expect(usernameFrom('_Some.Body__9_')).toBe('some-body-9');
    expect(usernameFrom('9lives')).toBe('lives');
    await setup();
    for (let i = 0; i <= AT_ONCE; i++) fixture.componentInstance.pick({ id: `${i}`, name: 'x', username: 'x' }, true);
    expect(fixture.componentInstance.picked().length).toBe(AT_ONCE);
  });
});
