import { TestBed } from '@angular/core/testing';
import spec from '../../../openapi.json';
import { BffService } from '../bff.service';
import { RolesComponent } from './roles.component';

describe('RolesComponent', () => {
  it('offers the four home and building roles and grants the one that was picked', async () => {
    const bff = jasmine.createSpyObj<BffService>('BffService', ['grantRole', 'revokeRole']);
    bff.grantRole.and.resolveTo({});
    TestBed.configureTestingModule({
      imports: [RolesComponent],
      providers: [{ provide: BffService, useValue: bff }],
    });
    const fixture = TestBed.createComponent(RolesComponent);
    fixture.componentInstance.user.set('alice');
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;

    for (const role of ['ROLE_HOME', 'ROLE_HOME_MANAGER', 'ROLE_HOME_CAMERA', 'ROLE_HOME_KIOSK']) {
      expect(page.querySelector(`[data-testid="grant-${role}"]`)).withContext(role).not.toBeNull();
    }
    page.querySelector<HTMLButtonElement>('[data-testid="grant-ROLE_HOME_CAMERA"]')!.click();
    await fixture.whenStable();
    expect(bff.grantRole).toHaveBeenCalledOnceWith('ROLE_HOME_CAMERA', 'alice');
  });

  it('offers exactly the roles the grant endpoint accepts', () => {
    TestBed.configureTestingModule({
      imports: [RolesComponent],
      providers: [{ provide: BffService, useValue: {} }],
    });
    const page = TestBed.createComponent(RolesComponent).componentInstance;
    const accepted = spec.paths['/bff/admin/roles/{roleName}/{user}'].post.parameters
      .find((p) => p.name === 'roleName')!.schema.pattern!.split('|');
    expect(page.roles.map((r) => r.role as string).sort()).toEqual([...accepted].sort());
  });
});
