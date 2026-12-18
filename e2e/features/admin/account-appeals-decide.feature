# FUNCTIONAL/WRITE coverage for the account-ban Appeals-decide console (admin-ui #65,
# admin-bff #189 — wave 3). DISTINCT from features/admin/appeals-decide.feature (which
# decides federation-api ModerationRequest rows, i.e. CONTENT moderation): this console
# is the ACCOUNT-level domain — AccountAppealAdminController's
# POST /bff/admin/account-appeals/{id}/decide?status=APPROVED|DENIED, which an ADMIN or
# SUPERADMIN drives from AccountAppealsComponent (/admin/account-appeals). An APPROVE
# decide does not merely flip a status column — it clears the appellant's underlying
# access_suspension PROFILE row FIRST (SuspensionService.clearByHandle), so "access
# restored" is asserted here as a REAL, re-read server state, never assumed from the
# decide call's 200 alone.
#
# Every scenario is victim-creates-first: the appellant submits their OWN real appeal
# via POST /bff/me/appeal (capturing the server-resolved id + handle — never a
# fabricated one), and the banning admin targets that EXACT captured handle so the
# later clearByHandle restore is measured against a row the platform itself created,
# not a probe.
#
# Honesty rules in force here:
#   - ALLOW (approve): a REAL PENDING appeal, banned first via the real BFF suspend
#     endpoint, is approved through the actual console button; the assertion is BOTH
#     the SAME evidence the operator sees (the row moved into the decided table with
#     status APPROVED, and out of the pending list) AND the underlying suspension
#     re-read via the BFF to confirm it is genuinely gone — an approve that didn't
#     restore anything would fail this second check even if the decide call itself
#     returned 200.
#   - ALLOW (deny): the sibling case — a real PENDING appeal is denied through the
#     console, and the assertion proves the underlying suspension is STILL active
#     (deny must never restore access).
#   - SUPERADMIN cross-domain: e2e-tenant2-admin bans + appeals against ITS OWN account
#     (domain-b); superadmin — who carries no domain-b affiliation — decides it
#     through the console, proving the unscoped SUPERADMIN reach this surface
#     documents (PrincipalDomain#superadmin), not merely an own-domain admin path.
#   - DENY (MOD): the design deliberately excludes MOD (AccountAppealAdminController's
#     own javadoc: MOD cannot ban/unban an account, so it has no business approving an
#     appeal against one). e2e-mod genuinely holds ROLE_MOD — not a no-role probe —
#     and attacks a REAL pending id a real appellant (e2e-user) just created; the
#     assertion is the REAL BFF response code (never inferred from the console simply
#     not rendering the route, which would only prove the UI hides it, not that the
#     server enforces it) AND the appeal is re-read afterwards to prove the attempt
#     changed nothing.
#
# @cluster — ships dark; config filters `not @cluster` so no live stack is needed.
@cluster @admin-ui @mutation
Feature: Account-ban Appeals console — real approve/deny writes, ADMIN/SUPERADMIN only

  Scenario: an admin approves a real pending account-ban appeal — access is restored (ALLOW)
    Given "e2e-mod" is logged in in their own context
    And "e2e-admin" is logged in in their own context
    When "e2e-mod" submits an account-ban appeal via the BFF
    And "e2e-admin" bans "e2e-mod"'s account permanently via the BFF
    And "e2e-admin" navigates to "/account-appeals"
    Then "e2e-admin" sees the "account-appeals-view" console
    When "e2e-admin" approves the pending appeal from "e2e-mod" through the console
    Then "e2e-admin" sees the appeal from "e2e-mod" decided as "APPROVED"
    And "e2e-admin" no longer sees an active PROFILE suspension for "e2e-mod" via the BFF

  Scenario: an admin denies a real pending account-ban appeal — access stays restricted (ALLOW, deny leg)
    Given "e2e-mod" is logged in in their own context
    And "e2e-admin" is logged in in their own context
    When "e2e-mod" submits an account-ban appeal via the BFF
    And "e2e-admin" bans "e2e-mod"'s account permanently via the BFF
    And "e2e-admin" navigates to "/account-appeals"
    When "e2e-admin" denies the pending appeal from "e2e-mod" through the console
    Then "e2e-admin" sees the appeal from "e2e-mod" decided as "DENIED"
    And "e2e-admin" still sees an active PROFILE suspension for "e2e-mod" via the BFF

  Scenario: a superadmin approves another brand's account-ban appeal — cross-domain reach (ALLOW)
    Given "e2e-tenant2-admin" is logged in in their own context
    And "e2e-superadmin" is logged in in their own context
    When "e2e-tenant2-admin" submits an account-ban appeal via the BFF
    And "e2e-tenant2-admin" bans "e2e-tenant2-admin"'s account permanently via the BFF
    And "e2e-superadmin" navigates to "/account-appeals"
    Then "e2e-superadmin" sees the "account-appeals-view" console
    When "e2e-superadmin" approves the pending appeal from "e2e-tenant2-admin" through the console
    Then "e2e-superadmin" sees the appeal from "e2e-tenant2-admin" decided as "APPROVED"
    And "e2e-superadmin" no longer sees an active PROFILE suspension for "e2e-tenant2-admin" via the BFF

  # MOD is deliberately excluded from this decide surface — proven at the BFF, not the
  # UI (a route-guard DENY only proves the console is hidden, not that the server
  # would reject the call if reached another way).
  Scenario: a mod cannot decide an account-ban appeal — the 403 is real, not UI-hidden (DENY)
    Given "e2e-user" is logged in in their own context
    And "e2e-mod" is logged in in their own context
    When "e2e-user" submits an account-ban appeal via the BFF
    And "e2e-mod" attempts to decide the appeal from "e2e-user" via the BFF
    Then the response status is 403
    And "e2e-user" still has a pending account-ban appeal via the BFF
