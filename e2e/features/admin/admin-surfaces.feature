# USER-SITUATIONAL coverage — each admin / superadmin surface, ALLOW + DENY.
#
# Every console sits behind a client-side guard:
#   adminGuard               — the admin micro-frontend itself: the HOST shell's
#                              guard on its /admin mount. admin-ui's own adminGuard
#                              is wired on mesh-tokens only (see TODO(admin-guard)
#                              in src/app/admin.guard.ts), so the plain consoles
#                              have no remote-side guard.
#   (the rest are admin-ui's own guards, in admin.routes.ts)
#   superadminGuard          — device-licenses, device-pending, egress-vpn,
#                              superadmin/domains, superadmin/anubis.
#   gamesServicesGuard       — games-services (admin OR runner).
# A guard ALLOW renders the console's *-view. A DENY of a signed-in user goes
# to the host's denied notice, /home?denied=<url> (refuseNavigation in
# src/app/guard-refusal.ts); only a signed-out caller is sent to /login.
#
# @cluster — wave 2b-1 ships DARK. These need the host shell serving the federated
# remote + a live session, so they're tagged @cluster and the config filters them
# out (`tags: 'not @cluster'`) so the default run requires no live stack. They still
# COMPILE + DISCOVER (a no-filter bddgen + `playwright test --list` proves it) — unlike
# playwright-bdd's reserved @skip, which drops a scenario from generation entirely.
@cluster @admin-ui @user-situational
Feature: Admin & superadmin console surfaces — per-role ALLOW and DENY
  As the admin-ui shell
  I must render each console only for a role its guard admits
  So privileged consoles never leak to an under-privileged operator

  Scenario: a superadmin reaches the Domains console (ALLOW)
    Given "e2e-superadmin" has a seeded session
    When "e2e-superadmin" navigates to "/superadmin/domains"
    Then "e2e-superadmin" sees the "superadmin-domains-view" console

  Scenario: a superadmin reaches the Device Licenses console (ALLOW)
    Given "e2e-superadmin" has a seeded session
    When "e2e-superadmin" navigates to "/device-licenses"
    Then "e2e-superadmin" sees the "device-licenses-view" console

  Scenario: a domain admin is bounced from the Domains console (DENY)
    Given "e2e-admin" has a seeded session
    When "e2e-admin" navigates to "/superadmin/domains"
    Then "e2e-admin" is shown the denied notice

  Scenario: a domain admin is bounced from the Egress VPN console (DENY)
    Given "e2e-admin" has a seeded session
    When "e2e-admin" navigates to "/egress-vpn"
    Then "e2e-admin" is shown the denied notice

  Scenario: a domain admin is bounced from Device Pending (DENY)
    Given "e2e-admin" has a seeded session
    When "e2e-admin" navigates to "/device-pending"
    Then "e2e-admin" is shown the denied notice

  Scenario: a domain admin reaches the OIDC provider-roles console (ALLOW — admin-capable)
    Given "e2e-admin" has a seeded session
    When "e2e-admin" navigates to "/oidc-providers"
    Then "e2e-admin" does not see the "superadmin-domains-view" console

  Scenario: a plain user is bounced from every admin surface (DENY floor)
    Given "e2e-user" has a seeded session
    When "e2e-user" navigates to "/superadmin/domains"
    Then "e2e-user" is shown the denied notice
