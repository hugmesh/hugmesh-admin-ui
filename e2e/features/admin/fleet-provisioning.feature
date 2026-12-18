# SUPERADMIN fleet provisioning coverage (fleet-provisioning.feature). The two SUPERADMIN-only
# surfaces this wave adds: (1) owner ASSIGNMENT on the existing phone-fleet console
# (/admin/phone-fleet → PUT /bff/superadmin/phone-devices/{id}/owner) — set the OPERATOR-
# AUTHORITATIVE physical_owner + owner_domain that ARE the tenancy wall for the public "My fleet"
# surface; and (2) the Fleet entitlements console (/admin/fleet-entitlements → grant/revoke the
# per-subject FLEET_ADMIN subscription). Both are SUPERADMIN-only + step-up gated at the BFF.
#
# Honesty rules (same as phone-management.feature):
#   - PATHS ARE HOST-ABSOLUTE (/admin/**): the harness drives the HOST front door; an un-prefixed
#     path falls into the host wildcard redirect and never touches superadminGuard.
#   - The provisioning UI steps drive the REAL console controls (owner inputs + Assign button, the
#     grant form + Revoke button) and hold the DOM to what the BFF returned — never a bare
#     "element exists".
#   - The menu split is a REAL superadminOnly assertion; the DENYs are REAL (a genuine ROLE_ADMIN
#     bounced by the guard, and a genuine ROLE_ADMIN's superadmin read rejected — 403 only).
#
# @cluster — ships dark; config filters `not @cluster` so no live stack is needed.
@cluster @admin-ui @fleet-entitlement
Feature: Fleet provisioning — superadmin owner assignment + fleet entitlements

  Scenario: a superadmin assigns a phone's fleet owner on the phone-fleet console
    Given "e2e-superadmin" is logged in
    When "e2e-superadmin" navigates to "/admin/phone-fleet"
    Then "e2e-superadmin" sees the "phone-fleet-view" console
    When "e2e-superadmin" assigns the first phone to owner "casdoor:e2e-fleet" in domain "domain-a"
    Then "e2e-superadmin" sees the first phone owned by "casdoor:e2e-fleet"

  Scenario: a superadmin reaches the Fleet entitlements console (ALLOW)
    Given "e2e-superadmin" has a seeded session
    When "e2e-superadmin" navigates to "/admin/fleet-entitlements"
    Then "e2e-superadmin" sees the "fleet-entitlements-view" console

  Scenario: a superadmin grants then revokes a fleet entitlement
    Given "e2e-superadmin" is logged in
    When "e2e-superadmin" navigates to "/admin/fleet-entitlements"
    Then "e2e-superadmin" sees the "fleet-entitlements-view" console
    When "e2e-superadmin" grants a fleet entitlement to "casdoor:e2e-fleet"
    Then "e2e-superadmin" sees a fleet entitlement for "casdoor:e2e-fleet"
    When "e2e-superadmin" revokes the fleet entitlement for "casdoor:e2e-fleet"
    Then "e2e-superadmin" sees no fleet entitlement for "casdoor:e2e-fleet"

  Scenario: the Fleet entitlements menu item is superadmin-only (surfaced vs hidden)
    Given "e2e-superadmin" has a seeded session in their own context
    And "e2e-admin" has a seeded session in their own context
    When "e2e-superadmin" navigates to "/admin"
    And "e2e-admin" navigates to "/admin"
    Then "e2e-superadmin" sees the "fleet-entitlements" menu item
    And "e2e-admin" does not see the "fleet-entitlements" menu item

  Scenario: a domain admin is bounced from the Fleet entitlements console (DENY)
    Given "e2e-admin" has a seeded session
    When "e2e-admin" navigates to "/admin/fleet-entitlements"
    Then "e2e-admin" is shown the denied notice

  # A domain admin genuinely holds ROLE_ADMIN — yet the entitlement admin surface is
  # hasRole('SUPERADMIN') only, so even the LIST is rejected outright: 403 only, never a 400.
  Scenario: a domain admin's fleet-entitlements read is rejected outright — 403 only (DENY)
    Given "e2e-admin" is logged in
    When "e2e-admin" GETs "/bff/superadmin/fleet-entitlements"
    Then the response status is 403
