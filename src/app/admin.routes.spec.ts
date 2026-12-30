import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Router, provideRouter } from '@angular/router';
import { ADMIN_ROUTES } from './admin.routes';
import { AdminComponent } from './admin.component';
import { UsageComponent } from './usage.component';
import { NamespaceAccessComponent } from './namespace-access.component';
import { RouteAccessComponent } from './route-access.component';
import { RouteDefinitionsComponent } from './route-definitions.component';
import { IsoDownloadsComponent } from './iso-downloads.component';
import { ArgocdDashboardComponent } from './argocd-dashboard.component';
import { AdminTaskWizardComponent } from './admin-task-wizard.component';
import { BackupComponent } from './backup/backup.component';
import { RecoveryComponent } from './backup/recovery.component';
import { BackupHistoryComponent } from './backup/backup-history.component';
import { AnnouncementListComponent } from './announcements/announcement-list.component';
import { DomainThemesComponent } from './themes/domain-themes.component';
import { DelegationComponent } from './delegation/delegation.component';
import { TestReportsComponent } from './test-reports/test-reports.component';
import { ImageGenComponent } from './image-gen/image-gen.component';
import { MfaSecurityComponent } from './mfa/mfa-security.component';
import { ForumAdminComponent } from './forum-admin/forum-admin.component';
import { AppealsComponent } from './appeals/appeals.component';
import { AccountAppealsComponent } from './account-appeals/account-appeals.component';
import { DeviceLicensesComponent } from './device-licenses.component';
import { DevicePendingComponent } from './device-pending.component';
import { PhoneFleetComponent } from './phone-fleet.component';
import { MyFleetComponent } from './my-fleet.component';
import { FleetEntitlementsComponent } from './fleet-entitlements.component';
import { StoragePoolsComponent } from './storage-pools.component';
import { DeviceRadiosComponent } from './device-radios.component';
import { DomainCapabilitiesComponent } from './domain-capabilities.component';
import { EgressVpnComponent } from './egress-vpn.component';
import { SuperadminDomainsComponent } from './superadmin-domains.component';
import { OidcProviderRolesComponent } from './oidc-provider-roles.component';
import { GamesServicesComponent } from './games-services/games-services.component';
import { AnubisAdminComponent } from './anubis-admin.component';
import { DesktopGovernanceComponent } from './desktop-governance/desktop-governance.component';
import { BackingServicesComponent } from './backing-services/backing-services.component';
import { adminGuard } from './admin.guard';
import { MeshTokensComponent } from './mesh-tokens.component';
import { superadminGuard } from './superadmin.guard';
import { fleetAdminGuard } from './fleet.guard';
import { gamesServicesGuard } from './games-services.guard';
import { WorkloadConsoleComponent } from './workload-console/workload-console.component';
import { WorkloadLogsComponent } from './workload-console/workload-logs.component';
import { WorkloadTerminalComponent } from './workload-console/workload-terminal.component';
import { workloadConsoleGuard } from './workload-console.guard';
import { BffService } from './bff.service';

/**
 * These specs lock down the federation contract: `./routes` (exposed under the
 * remote name "admin") is the single module the hugmesh.net host mounts
 * at /admin. The host depends on these exact paths and components, so a
 * regression here would silently break the host's admin console.
 */
describe('ADMIN_ROUTES (exposed ./routes federation contract)', () => {
  const byPath = (path: string) => ADMIN_ROUTES.find((r) => r.path === path);

  it('exposes the allowlist console at the empty path (default mount point)', () => {
    const root = byPath('');
    expect(root).toBeDefined();
    expect(root!.component).toBe(AdminComponent);
  });

  it('wires each feature route to its dedicated component', () => {
    expect(byPath('usage')!.component).toBe(UsageComponent);
    expect(byPath('namespaces')!.component).toBe(NamespaceAccessComponent);
    expect(byPath('delegation')!.component).toBe(DelegationComponent);
    expect(byPath('route-access')!.component).toBe(RouteAccessComponent);
    expect(byPath('routes')!.component).toBe(RouteDefinitionsComponent);
    expect(byPath('isos')!.component).toBe(IsoDownloadsComponent);
    expect(byPath('argocd')!.component).toBe(ArgocdDashboardComponent);
    expect(byPath('tasks')!.component).toBe(AdminTaskWizardComponent);
    expect(byPath('backup')!.component).toBe(BackupComponent);
    expect(byPath('recovery')!.component).toBe(RecoveryComponent);
    expect(byPath('backups')!.component).toBe(BackupHistoryComponent);
    expect(byPath('announcements')!.component).toBe(AnnouncementListComponent);
    // Per-domain themes: the editor the operator sets a domain's brand from.
    expect(byPath('themes')!.component).toBe(DomainThemesComponent);
    expect(byPath('test-reports')!.component).toBe(TestReportsComponent);
    expect(byPath('image-gen')!.component).toBe(ImageGenComponent);
    expect(byPath('forum')!.component).toBe(ForumAdminComponent);
    expect(byPath('appeals')!.component).toBe(AppealsComponent);
    expect(byPath('account-appeals')!.component).toBe(AccountAppealsComponent);
    expect(byPath('security')!.component).toBe(MfaSecurityComponent);
    expect(byPath('device-licenses')!.component).toBe(DeviceLicensesComponent);
    expect(byPath('device-pending')!.component).toBe(DevicePendingComponent);
    expect(byPath('phone-fleet')!.component).toBe(PhoneFleetComponent);
    expect(byPath('my-fleet')!.component).toBe(MyFleetComponent);
    expect(byPath('fleet-entitlements')!.component).toBe(FleetEntitlementsComponent);
    expect(byPath('node-storage')!.component).toBe(StoragePoolsComponent);
    expect(byPath('device-radios')!.component).toBe(DeviceRadiosComponent);
    expect(byPath('domain-capabilities')!.component).toBe(DomainCapabilitiesComponent);
    expect(byPath('egress-vpn')!.component).toBe(EgressVpnComponent);
    expect(byPath('superadmin/domains')!.component).toBe(SuperadminDomainsComponent);
    expect(byPath('oidc-providers')!.component).toBe(OidcProviderRolesComponent);
    expect(byPath('desktop')!.component).toBe(DesktopGovernanceComponent);
    expect(byPath('games-services')!.component).toBe(GamesServicesComponent);
    expect(byPath('superadmin/anubis')!.component).toBe(AnubisAdminComponent);
  });

  it('exposes exactly the forty-five admin views the host expects (incl. delegation + the roles grant/revoke console + appeals + account-appeals + the self-service security/MFA console + device-licenses + device-pending + phone-fleet + my-fleet + fleet-entitlements + node-storage + device-radios + mesh-tokens + domain-capabilities + tor-addresses + desktop governance + egress-vpn + extension-pools + superadmin/domains + oidc-providers + games-services + superadmin/anubis + cloud-backups + backing-services + image-gen + per-domain themes + the HIDDEN-tier workloads console + its logs/terminal sub-views)', () => {
    expect(ADMIN_ROUTES.map((r) => r.path)).toEqual([
      '',
      'usage',
      'namespaces',
      'delegation',
      'roles',
      'route-access',
      'routes',
      'isos',
      'argocd',
      'tasks',
      'backup',
      'recovery',
      'backups',
      'cloud-backups',
      'backing-services',
      'announcements',
      'themes',
      'themes/policy',
      'themes/favicon',
      'test-reports',
      'image-gen',
      'forum',
      'appeals',
      'account-appeals',
      'security',
      'device-licenses',
      'device-pending',
      'phone-fleet',
      'my-fleet',
      'fleet-entitlements',
      'node-storage',
      'device-radios',
      'mesh-tokens',
      'domain-capabilities',
      'tor-addresses',
      'network',
      'wiki-offline',
      'home-building',
      'egress-vpn',
      'extension-pools',
      'superadmin/domains',
      'superadmin/go-live',
      'superadmin/pages',
      'superadmin/shell-options',
      'superadmin/app-settings',
      'superadmin/github',
      'members',
      'oidc-providers',
      'member-defaults',
      'discord-servers',
      'federation',
      'desktop',
      'games-services',
      'superadmin/anubis',
      'workloads',
      'workloads/logs',
      'workloads/terminal',
    ]);
  });

  it('grant-gates the HIDDEN-tier workload console + its DANGEROUS sub-views (behind the workload-console grant guard)', () => {
    const wc = byPath('workloads');
    expect(wc).toBeDefined();
    expect(wc!.component).toBe(WorkloadConsoleComponent);
    expect(wc!.canActivate).toEqual([workloadConsoleGuard]);

    const logs = byPath('workloads/logs');
    expect(logs!.component).toBe(WorkloadLogsComponent);
    expect(logs!.canActivate).toEqual([workloadConsoleGuard]);

    const term = byPath('workloads/terminal');
    expect(term!.component).toBe(WorkloadTerminalComponent);
    expect(term!.canActivate).toEqual([workloadConsoleGuard]);
  });

  it('superadmin-gates the device-licenses console (additive, behind the superadmin guard)', () => {
    expect(byPath('device-licenses')!.canActivate).toEqual([superadminGuard]);
  });

  it('superadmin-gates the device-pending pick-list (assign enrolled nodes; behind the superadmin guard)', () => {
    const dp = byPath('device-pending');
    expect(dp).toBeDefined();
    expect(dp!.component).toBe(DevicePendingComponent);
    expect(dp!.canActivate).toEqual([superadminGuard]);
  });

  it('superadmin-gates the phone-fleet console (read-only MDM phone registry; behind the superadmin guard)', () => {
    const pf = byPath('phone-fleet');
    expect(pf).toBeDefined();
    expect(pf!.component).toBe(PhoneFleetComponent);
    expect(pf!.canActivate).toEqual([superadminGuard]);
  });

  it('fleet-gates the my-fleet owner console (fleetAdminGuard — fleet_admin/admin/superadmin; the BFF enforces the entitlement + owner wall)', () => {
    const mf = byPath('my-fleet');
    expect(mf).toBeDefined();
    expect(mf!.component).toBe(MyFleetComponent);
    expect(mf!.canActivate).toEqual([fleetAdminGuard]);
  });

  it('superadmin-gates the fleet-entitlements console (grant/revoke the FLEET_ADMIN subscription; behind the superadmin guard)', () => {
    const fe = byPath('fleet-entitlements');
    expect(fe).toBeDefined();
    expect(fe!.component).toBe(FleetEntitlementsComponent);
    expect(fe!.canActivate).toEqual([superadminGuard]);
  });

  it('superadmin-gates the egress-vpn console (additive, behind the superadmin guard)', () => {
    const ev = byPath('egress-vpn');
    expect(ev).toBeDefined();
    expect(ev!.component).toBe(EgressVpnComponent);
    expect(ev!.canActivate).toEqual([superadminGuard]);
  });

  it('superadmin-gates the backing-services console (managed cross-domain infra; behind the superadmin guard)', () => {
    const bs = byPath('backing-services');
    expect(bs).toBeDefined();
    expect(bs!.component).toBe(BackingServicesComponent);
    expect(bs!.canActivate).toEqual([superadminGuard]);
  });

  it('superadmin-gates the domains console (multi-tenancy PR9, behind the superadmin guard)', () => {
    const domains = byPath('superadmin/domains');
    expect(domains).toBeDefined();
    expect(domains!.component).toBe(SuperadminDomainsComponent);
    expect(domains!.canActivate).toEqual([superadminGuard]);
  });

  it('leaves the desktop-governance console UN-superadmin-guarded (ADMIN/SUPERADMIN; the BFF gates ADMIN/SUPERADMIN own-domain)', () => {
    const desktop = byPath('desktop');
    expect(desktop).toBeDefined();
    expect(desktop!.component).toBe(DesktopGovernanceComponent);
    expect(desktop!.canActivate).toBeUndefined();
  });

  it('games-gates the games-services operator console (behind the games-services guard)', () => {
    const gs = byPath('games-services');
    expect(gs).toBeDefined();
    expect(gs!.component).toBe(GamesServicesComponent);
    expect(gs!.canActivate).toEqual([gamesServicesGuard]);
  });

  it('superadmin-gates the anubis console (read-only PoW sidecar view, behind the superadmin guard)', () => {
    const anubis = byPath('superadmin/anubis');
    expect(anubis).toBeDefined();
    expect(anubis!.component).toBe(AnubisAdminComponent);
    expect(anubis!.canActivate).toEqual([superadminGuard]);
  });

  it('exposes the appeals console as a plain ADMIN route (no superadmin guard)', () => {
    const appeals = byPath('appeals');
    expect(appeals).toBeDefined();
    expect(appeals!.component).toBe(AppealsComponent);
    expect(appeals!.canActivate).toBeUndefined();
  });

  it('exposes the account-appeals console as a plain ADMIN route (no superadmin guard) — DISTINCT from the content-moderation appeals console', () => {
    const accountAppeals = byPath('account-appeals');
    expect(accountAppeals).toBeDefined();
    expect(accountAppeals!.component).toBe(AccountAppealsComponent);
    expect(accountAppeals!.canActivate).toBeUndefined();
  });

  it('exposes the node-storage console as a plain ADMIN route (ADMIN-CAPABLE — the deliberate divergence from device-licenses; ownership is gated by the BFF)', () => {
    const storage = byPath('node-storage');
    expect(storage).toBeDefined();
    expect(storage!.component).toBe(StoragePoolsComponent);
    expect(storage!.canActivate).toBeUndefined();
  });

  it('exposes the device-radios console as a plain ADMIN route (ADMIN-CAPABLE — the same node-storage divergence; ownership is gated by the BFF)', () => {
    const radios = byPath('device-radios');
    expect(radios).toBeDefined();
    expect(radios!.component).toBe(DeviceRadiosComponent);
    expect(radios!.canActivate).toBeUndefined();
  });

  it('exposes the domain-capabilities console as a plain ADMIN route (no route guard — the BFF list endpoint itself scopes an ADMIN to their own domain vs. every domain for a SUPERADMIN)', () => {
    const dc = byPath('domain-capabilities');
    expect(dc).toBeDefined();
    expect(dc!.component).toBe(DomainCapabilitiesComponent);
    expect(dc!.canActivate).toBeUndefined();
  });

  /**
   * The WHOLE path→guard map, pinned in one place (see the GUARD POLICY note on ADMIN_ROUTES).
   * `undefined` is deliberate: the landing and the plain consoles carry NO remote-side guard —
   * their client gate is the host shell's `/admin` guard. A guard added to or dropped from any
   * route fails here, so the README routes/guard tables and the docblocks that describe this map
   * get revisited in the same change.
   */
  const EXPECTED_GUARDS: Record<string, CanActivateFn[] | undefined> = {
    '': undefined,
    'usage': undefined,
    'namespaces': undefined,
    'delegation': undefined,
    'roles': undefined,
    'route-access': undefined,
    'routes': undefined,
    'isos': undefined,
    'argocd': undefined,
    'tasks': undefined,
    'backup': undefined,
    'recovery': undefined,
    'backups': undefined,
    'cloud-backups': undefined,
    'backing-services': [superadminGuard],
    'announcements': undefined,
    'themes': undefined,
    'themes/policy': undefined,
    'themes/favicon': undefined,
    'test-reports': undefined,
    'image-gen': undefined,
    'forum': undefined,
    'appeals': undefined,
    'account-appeals': undefined,
    'security': undefined,
    'device-licenses': [superadminGuard],
    'device-pending': [superadminGuard],
    'phone-fleet': [superadminGuard],
    'my-fleet': [fleetAdminGuard],
    'fleet-entitlements': [superadminGuard],
    'node-storage': undefined,
    'device-radios': undefined,
    'mesh-tokens': [adminGuard],
    'domain-capabilities': undefined,
    'tor-addresses': undefined,
    'network': undefined,
    'wiki-offline': undefined,
    'home-building': undefined,
    'egress-vpn': [superadminGuard],
    'extension-pools': undefined,
    'superadmin/domains': [superadminGuard],
    'superadmin/go-live': [superadminGuard],
    'superadmin/pages': [superadminGuard],
    'superadmin/shell-options': [superadminGuard],
    'superadmin/app-settings': [superadminGuard],
    'superadmin/github': [superadminGuard],
    'members': undefined,
    'oidc-providers': undefined,
    'member-defaults': undefined,
    'discord-servers': undefined,
    'federation': undefined,
    'desktop': undefined,
    'games-services': [gamesServicesGuard],
    'superadmin/anubis': [superadminGuard],
    'workloads': [workloadConsoleGuard],
    'workloads/logs': [workloadConsoleGuard],
    'workloads/terminal': [workloadConsoleGuard],
  };

  it('pins the whole path→guard map (plain consoles carry no remote-side guard; the rest carry their audience guard)', () => {
    const actual: Record<string, unknown> = {};
    for (const route of ADMIN_ROUTES) actual[route.path!] = route.canActivate;
    expect(actual).toEqual(EXPECTED_GUARDS);
  });

  it('wires adminGuard onto mesh-tokens ONLY — TODO(admin-guard) option (b) adopted for that one credential-minting route; every other route stays as the README/docblocks say', () => {
    for (const route of ADMIN_ROUTES) {
      if (route.path === 'mesh-tokens') continue;
      expect(route.canActivate ?? []).withContext(`route '${route.path}'`).not.toContain(adminGuard);
    }
  });

  it('admin-guards the mesh-tokens issuing console (ADMIN/SUPERADMIN; never stacked with an audience guard)', () => {
    const mt = byPath('mesh-tokens');
    expect(mt).toBeDefined();
    expect(mt!.component).toBe(MeshTokensComponent);
    expect(mt!.canActivate).toEqual([adminGuard]);
  });

  it('declares every route with either a component or children (no dead routes)', () => {
    for (const route of ADMIN_ROUTES) {
      expect(route.component || route.children).withContext(`route ${route.path}`).toBeTruthy();
    }
  });

  it('contains no duplicate paths', () => {
    const paths = ADMIN_ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

/** Write the `hug.session` mirror a persona's login leaves (as the login remote writes it), or, for
 *  `null`, make sure there is none: a mirror seeded earlier in the same `it` must not leak into a
 *  "signed out" case. */
function seedMirror(roles: string[] | null): void {
  if (!roles) {
    localStorage.removeItem('hug.session');
    return;
  }
  localStorage.setItem('hug.session', JSON.stringify({
    id: 'google:e2e@example.test', label: 'e2e', provider: 'google', roles, registrationComplete: true,
  }));
}

/**
 * Router-level pin of the two regressions that ruled out wiring adminGuard onto the plain routes
 * as written (see TODO(admin-guard) in admin.guard.ts). ADMIN_ROUTES is mounted exactly as the
 * standalone dev shell mounts it (`app.routes.ts`: `{ path: '', children: ADMIN_ROUTES }`), plus
 * stub `/login` and `/home` routes so a redirect is observable. The REAL guards and the REAL
 * SessionService run, fed by the `hug.session` localStorage mirror (seeded, stale, or absent). No
 * RouterOutlet is rendered, so an activated route does not instantiate its console (none of its
 * BFF calls fire).
 *
 * What this can and cannot show: it runs this remote's router config in isolation. It does not
 * load the host shell, so the host's own `/admin` guard (which reads roles hydrated from
 * `GET /bff/session`) is not in the picture; the "host admitted them" premise of the stale- and
 * absent-mirror cases is taken from hugmesh-host-shell's code, not exercised here.
 *
 * The workloads routes are left out on purpose: workloadConsoleGuard makes a live BFF probe.
 */
describe('ADMIN_ROUTES guard wiring (router-level, standalone mount)', () => {
  @Component({ standalone: true, template: '' })
  class StubComponent {}

  const KEY = 'hug.session';
  let saved: string | null;

  beforeEach(() => {
    saved = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
  });

  afterEach(() => {
    if (saved === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, saved);
  });

  /** Seed the mirror BEFORE anything injects SessionService (its signal reads the key once, at
   *  construction), then navigate and report where the router settled. `null` = no mirror. */
  async function navigateAs(roles: string[] | null, url: string): Promise<string> {
    seedMirror(roles);
    TestBed.configureTestingModule({
      providers: [provideRouter([
        { path: 'login', component: StubComponent },
        { path: 'home', component: StubComponent },
        { path: '', children: ADMIN_ROUTES },
      ])],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    return router.url;
  }

  it('does not bounce a caller with NO hug.session mirror off the landing or a plain console (cookie-only session the host supports; the dev shell writes no mirror)', async () => {
    expect(await navigateAs(null, '/')).toBe('/');
    TestBed.resetTestingModule();
    expect(await navigateAs(null, '/node-storage')).toBe('/node-storage');
  });

  it('does not bounce a caller whose mirror predates a mid-session admin grant (still says "user") off the landing or a plain console', async () => {
    expect(await navigateAs(['user'], '/')).toBe('/');
    TestBed.resetTestingModule();
    expect(await navigateAs(['user'], '/device-radios')).toBe('/device-radios');
  });

  it('still lets the audience guards refuse: an admin without superadmin is sent to the denied notice (not /login) from a superadmin-only console', async () => {
    expect(await navigateAs(['admin'], '/device-licenses')).toBe('/home?denied=%2Fdevice-licenses');
  });

  it('still admits each audience to its own console (superadmin, bare fleet_admin, bare games_services_runner)', async () => {
    expect(await navigateAs(['superadmin'], '/device-licenses')).toBe('/device-licenses');
    TestBed.resetTestingModule();
    expect(await navigateAs(['fleet_admin'], '/my-fleet')).toBe('/my-fleet');
    TestBed.resetTestingModule();
    expect(await navigateAs(['games_services_runner'], '/games-services')).toBe('/games-services');
  });

  it('mesh-tokens: adminGuard admits admin, admin+superadmin and superadmin-ONLY; sends a signed-in user/mod to the denied notice and a caller with no mirror to /login', async () => {
    expect(await navigateAs(['admin'], '/mesh-tokens')).toBe('/mesh-tokens');
    TestBed.resetTestingModule();
    expect(await navigateAs(['admin', 'superadmin'], '/mesh-tokens')).toBe('/mesh-tokens');
    TestBed.resetTestingModule();
    expect(await navigateAs(['superadmin'], '/mesh-tokens')).toBe('/mesh-tokens');
    TestBed.resetTestingModule();
    expect(await navigateAs(['user'], '/mesh-tokens')).toBe('/home?denied=%2Fmesh-tokens');
    TestBed.resetTestingModule();
    expect(await navigateAs(['mod'], '/mesh-tokens')).toBe('/home?denied=%2Fmesh-tokens');
    TestBed.resetTestingModule();
    expect(await navigateAs(null, '/mesh-tokens')).toBe('/login');
  });
});

/**
 * Where every guarded console sends each seeded persona, with ADMIN_ROUTES mounted under `/admin`
 * the way the host mounts the remote (so the `?denied=` value is the URL the browser showed). The
 * role sets are the ones `GET /bff/session` returned for each persona on the local stack during the
 * 2026-11-11 GUI retest. Before this pin, every SIGNED-IN refusal below went to `/login`: the sign-in
 * form under a header that still showed the user signed in, which reads as a logout.
 *
 * `allowed` = the console activates; `denied` = `/home?denied=<url>` (the host shell's DENIED_PATH
 * contract, hugmesh-host-shell `guards/role-guard.factory.ts`); `login` = `/login` (no session);
 * `probe` = workloadConsoleGuard admitted the role and asked the BFF, which (stubbed dark here)
 * bounced it to `/admin`.
 */
describe('ADMIN_ROUTES refusal destinations per persona (router-level, mounted under /admin)', () => {
  @Component({ standalone: true, template: '' })
  class StubComponent {}

  const KEY = 'hug.session';
  let saved: string | null;

  beforeEach(() => {
    saved = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
  });

  afterEach(() => {
    if (saved === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, saved);
  });

  type Outcome = 'allowed' | 'denied' | 'login' | 'probe';

  const ROUTES = [
    'backing-services', 'device-licenses', 'device-pending', 'phone-fleet', 'fleet-entitlements',
    'egress-vpn', 'superadmin/domains', 'superadmin/anubis', 'games-services', 'mesh-tokens',
    'my-fleet', 'workloads',
  ] as const;
  type GuardedRoute = typeof ROUTES[number];

  const SUPERADMIN_ONLY: GuardedRoute[] = [
    'backing-services', 'device-licenses', 'device-pending', 'phone-fleet', 'fleet-entitlements',
    'egress-vpn', 'superadmin/domains', 'superadmin/anubis',
  ];
  const each = (routes: readonly GuardedRoute[], o: Outcome) => Object.fromEntries(routes.map((r) => [r, o]));

  const PERSONAS: { name: string; roles: string[] | null; expect: Record<GuardedRoute, Outcome> }[] = [
    {
      name: 'signed out (no mirror)', roles: null,
      expect: each(ROUTES, 'login') as Record<GuardedRoute, Outcome>,
    },
    {
      name: 'e2e-user', roles: ['user'],
      expect: each(ROUTES, 'denied') as Record<GuardedRoute, Outcome>,
    },
    {
      name: 'e2e-mod', roles: ['mod'],
      expect: each(ROUTES, 'denied') as Record<GuardedRoute, Outcome>,
    },
    {
      name: 'e2e-admin', roles: ['admin', 'user'],
      expect: { ...each(SUPERADMIN_ONLY, 'denied'), 'games-services': 'denied', 'mesh-tokens': 'allowed', 'my-fleet': 'allowed', workloads: 'probe' } as Record<GuardedRoute, Outcome>,
    },
    {
      name: 'e2e-gamesadmin', roles: ['admin', 'games', 'games_admin', 'user'],
      expect: { ...each(SUPERADMIN_ONLY, 'denied'), 'games-services': 'denied', 'mesh-tokens': 'allowed', 'my-fleet': 'allowed', workloads: 'probe' } as Record<GuardedRoute, Outcome>,
    },
    {
      name: 'e2e-superadmin', roles: ['superadmin'],
      expect: { ...each(SUPERADMIN_ONLY, 'allowed'), 'games-services': 'denied', 'mesh-tokens': 'allowed', 'my-fleet': 'allowed', workloads: 'probe' } as Record<GuardedRoute, Outcome>,
    },
    {
      name: 'mesh-operator', roles: ['admin', 'fleet_admin', 'forum', 'games', 'games_admin', 'mastodon', 'matrix', 'mod', 'superadmin', 'user', 'wiki'],
      expect: { ...each(SUPERADMIN_ONLY, 'allowed'), 'games-services': 'denied', 'mesh-tokens': 'allowed', 'my-fleet': 'allowed', workloads: 'probe' } as Record<GuardedRoute, Outcome>,
    },
  ];

  async function settle(roles: string[] | null, route: GuardedRoute): Promise<string> {
    seedMirror(roles);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: StubComponent },
          { path: 'home', component: StubComponent },
          { path: 'admin', children: ADMIN_ROUTES },
        ]),
        // workloadConsoleGuard's server probe, stubbed dark (404 -> null): never a live call.
        { provide: BffService, useValue: { workloadCapability: () => Promise.resolve(null) } },
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl(`/admin/${route}`);
    return router.url;
  }

  function expected(outcome: Outcome, route: GuardedRoute): string {
    switch (outcome) {
      case 'allowed': return `/admin/${route}`;
      case 'denied': return `/home?denied=${encodeURIComponent(`/admin/${route}`)}`;
      case 'login': return '/login';
      case 'probe': return '/admin';
    }
  }

  for (const p of PERSONAS) {
    it(`${p.name}: every guarded console lands where the persona's roles say`, async () => {
      for (const route of ROUTES) {
        TestBed.resetTestingModule();
        expect(await settle(p.roles, route)).withContext(`${p.name} -> /admin/${route}`).toBe(expected(p.expect[route], route));
      }
    });
  }

  it('never sends a SIGNED-IN persona to /login from any guarded console', async () => {
    for (const p of PERSONAS.filter((x) => x.roles !== null)) {
      for (const route of ROUTES) {
        TestBed.resetTestingModule();
        expect(await settle(p.roles, route)).withContext(`${p.name} -> /admin/${route}`).not.toBe('/login');
      }
    }
  });
});
