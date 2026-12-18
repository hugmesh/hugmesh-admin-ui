# FUNCTIONAL/WRITE coverage for the Namespace Access console (admin-ui #wave2). The
# console's write seam is AdminController's POST /bff/admin/namespace-access
# (ROLE_ADMIN), which grants a user access to one of AccountStore.NAMESPACES, scoped to
# the granting admin's own domain (namespaceOut reads store.allGrants(scope.domain()) for
# a domain-scoped caller).
#
# Honesty rules in force here:
#   - The ALLOW write is REAL: e2e-admin drives the actual console form and the
#     assertion is the SAME evidence the operator sees — the granted user's row rendered
#     in the grants list from the server's response.
#   - The role DENY is a REAL POST with a bean-valid body (a valid namespace from
#     AccountStore.NAMESPACES, so a 400 can never shadow the authz verdict) → 403 only.
#     e2e-mod genuinely holds ROLE_MOD (a sibling role with real moderation power, not a
#     no-role probe) and is still denied — admin-only means admin-only.
#   - The cross-domain isolation DENY follows victim-creates-first: e2e-admin (the
#     victim/creator) grants a REAL, server-issued row via the BFF; e2e-tenant2-admin then
#     reads its OWN domain-scoped grants list and must NOT see that row (the admin-bff
#     domain-scopes the read, not merely obscures it in the UI) — and the row is confirmed
#     still visible to its owner, e2e-admin, so this is a scoping proof, not a
#     "vanished data" false negative.
#
# @cluster — ships dark; config filters `not @cluster` so no live stack is needed.
@cluster @admin-ui @mutation
Feature: Namespace Access console — real grant writes, admin-only, domain-scoped

  Scenario: a domain admin grants a user access to a namespace through the console (ALLOW)
    Given "e2e-admin" is logged in
    When "e2e-admin" navigates to "/namespaces"
    Then "e2e-admin" sees the "ns-view" console
    When "e2e-admin" grants namespace access to a user through the console
    Then the granted user appears in "e2e-admin"'s namespace grants list

  Scenario: a mod cannot grant namespace access — admin-only (DENY)
    Given "e2e-mod" is logged in
    When "e2e-mod" POSTs to "/bff/admin/namespace-access" with body:
      """
      {"user":"e2e-deny-probe-ns@example.test","namespace":"observability"}
      """
    Then the response status is 403

  Scenario: a cross-domain admin's namespace grants list does not include another brand's grant (victim-creates-first)
    Given "e2e-admin" is logged in in their own context
    And "e2e-tenant2-admin" is logged in in their own context
    When "e2e-admin" grants namespace access to a user via the BFF
    Then the granted user does not appear in "e2e-tenant2-admin"'s namespace grants list (via the BFF)
    And the granted user appears in "e2e-admin"'s namespace grants list (via the BFF)
