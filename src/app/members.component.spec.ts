import { TestBed } from '@angular/core/testing';
import { BffService } from './bff.service';
import { MembersComponent } from './members.component';

describe('MembersComponent', () => {
  const bff = jasmine.createSpyObj<BffService>('BffService', ['memberGrantableRoles', 'memberCreate', 'memberRole', 'memberResetPassword', 'invite']);

  beforeEach(async () => {
    bff.memberGrantableRoles.and.resolveTo(['USER', 'MOD', 'MATRIX']);
    await TestBed.configureTestingModule({
      imports: [MembersComponent],
      providers: [{ provide: BffService, useValue: bff }],
    }).compileComponents();
  });

  it('offers the roles the server allows, never USER', async () => {
    const f = TestBed.createComponent(MembersComponent);
    await f.componentInstance.ngOnInit();
    expect(f.componentInstance.allowed()).toEqual(['MOD', 'MATRIX']);
  });

  it('creates a member with the chosen roles and shows the generated password', async () => {
    bff.memberCreate.and.resolveTo({ username: 'new-one', password: 'GeneratedPw123456', roles: ['USER', 'MATRIX'], mustChangePassword: true });
    const f = TestBed.createComponent(MembersComponent);
    const c = f.componentInstance;
    await c.ngOnInit();
    c.username = 'new-one';
    c.chosen['MATRIX'] = true;
    await c.create();
    expect(bff.memberCreate).toHaveBeenCalledWith({ username: 'new-one', email: null, password: null, roles: ['MATRIX'] });
    expect(c.created()?.password).toBe('GeneratedPw123456');
  });

  it('invites a Google member to register themselves, with no account or password made here', async () => {
    bff.memberCreate.calls.reset();
    bff.invite.and.resolveTo({ emails: ['pat@gmail.com'], discord: [] });
    const f = TestBed.createComponent(MembersComponent);
    const c = f.componentInstance;
    await c.ngOnInit();
    c.signIn = 'google';
    c.handle = ' Pat@Gmail.com ';
    await c.create();
    expect(bff.invite).toHaveBeenCalledWith('email', 'pat@gmail.com');
    expect(bff.memberCreate).not.toHaveBeenCalled();
    expect(c.invited()).toEqual({ provider: 'google', value: 'pat@gmail.com' });
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="mt-invited"]')?.textContent).toContain('pat@gmail.com');
  });

  it('invites a Discord member by username, and a Google one by the email field when no handle is typed', async () => {
    bff.invite.and.resolveTo({ emails: [], discord: ['dee_99'] });
    const f = TestBed.createComponent(MembersComponent);
    const c = f.componentInstance;
    await c.ngOnInit();
    c.signIn = 'discord';
    c.handle = 'Dee_99';
    await c.create();
    expect(bff.invite).toHaveBeenCalledWith('discord', 'dee_99');

    bff.invite.and.resolveTo({ emails: ['gina@gmail.com'], discord: [] });
    c.signIn = 'google';
    c.handle = '';
    c.email = 'Gina@gmail.com';
    await c.create();
    expect(bff.invite).toHaveBeenCalledWith('email', 'gina@gmail.com');
  });

  it('says so when the invite was not saved, and asks for the handle when none is given', async () => {
    bff.invite.and.resolveTo({ emails: [], discord: [] });
    const f = TestBed.createComponent(MembersComponent);
    const c = f.componentInstance;
    await c.ngOnInit();
    c.signIn = 'google';
    c.handle = 'pat@gmail.com';
    await c.create();
    expect(c.createError()).toContain('not saved');
    expect(c.invited()).toBeNull();
    c.signIn = 'discord';
    c.handle = '';
    await c.create();
    expect(c.createError()).toContain('Discord username');
  });

  it('resets a member with a generated password, shows it once, and clears a typed one', async () => {
    bff.memberResetPassword.and.resolveTo({ username: 'lavender', password: 'GeneratedPw123456', mustChangePassword: true });
    const f = TestBed.createComponent(MembersComponent);
    const c = f.componentInstance;
    await c.ngOnInit();
    c.resetUser = ' Lavender ';
    await c.resetMember();
    expect(bff.memberResetPassword).toHaveBeenCalledWith('lavender', null);
    expect(c.reset()).toEqual({ username: 'lavender', password: 'GeneratedPw123456' });
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="mt-reset-generated"]')?.textContent)
      .toBe('GeneratedPw123456');

    bff.memberResetPassword.and.resolveTo({ username: 'lavender', password: null, mustChangePassword: true });
    c.resetPassword = 'a-typed-first-pass';
    await c.resetMember();
    expect(bff.memberResetPassword).toHaveBeenCalledWith('lavender', 'a-typed-first-pass');
    expect(c.resetPassword).toBe('');
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="mt-reset-generated"]')).toBeNull();
  });

  it('shows why a reset was refused', async () => {
    bff.memberResetPassword.and.rejectWith(new Error('you may not reset the password of a member who holds ADMIN'));
    const f = TestBed.createComponent(MembersComponent);
    const c = f.componentInstance;
    await c.ngOnInit();
    c.resetUser = 'boss';
    await c.resetMember();
    expect(c.resetError()).toContain('holds ADMIN');
    expect(c.reset()).toBeNull();
  });

  it('shows the refusal text when the server says no', async () => {
    bff.memberRole.and.rejectWith(new Error('you may not change the role MOD'));
    const f = TestBed.createComponent(MembersComponent);
    const c = f.componentInstance;
    await c.ngOnInit();
    c.roleUser = 'x';
    await c.change(true);
    expect(c.roleError()).toContain('you may not change');
  });
});
