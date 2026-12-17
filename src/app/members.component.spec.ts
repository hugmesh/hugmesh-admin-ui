import { TestBed } from '@angular/core/testing';
import { BffService } from './bff.service';
import { MembersComponent } from './members.component';

describe('MembersComponent', () => {
  const bff = jasmine.createSpyObj<BffService>('BffService', ['memberGrantableRoles', 'memberCreate', 'memberRole']);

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
