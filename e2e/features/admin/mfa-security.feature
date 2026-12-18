# MFA SECURITY console (/admin/security → MfaSecurityComponent, mfa-security-view)
# + the shared inline step-up dialog (MfaStepUpDialogComponent, mfa-stepup-dialog)
# that device-licenses, cloud-backups restore and the workload console all reuse.
# This surface had ZERO e2e despite being the step-up primitive every privileged
# console leans on. Covered here:
#   - cross-user FACTOR ISOLATION: the admin-bff derives the owner from the session
#     subject, never a body field, so one admin's real factor is invisible to another
#     (victim-creates-first — no TOTP needed, enroll alone creates the pending factor).
#   - the DARK default-stack reality (app.casdoor.mfa.enabled=false → the console
#     honestly says "not enabled yet").
#   - the step-up-gated remove + regenerate JOURNEY through the shared dialog, with a
#     REAL RFC-6238 code — the enabled-feature path.
#
# @cluster — needs a live Casdoor + admin-bff; ships dark.
@cluster @admin-ui @mfa
Feature: MFA security console — cross-user factor isolation and the step-up-gated journey

  # Owner scope: a factor enrolled in e2e-admin's context is theirs alone. The
  # BFF never takes an owner from the request body, so e2e-tenant2-admin — reading their
  # OWN list in their OWN context — cannot see (or address) it. Enroll (no verify) is
  # enough to create the real pending factor the isolation is proven against.
  Scenario: one admin's enrolled factor is invisible to another admin (owner-scope isolation)
    Given "e2e-admin" is logged in in their own context
    And "e2e-tenant2-admin" is logged in in their own context
    When "e2e-admin" starts TOTP enrollment via the BFF
    Then "e2e-admin"'s factor list contains their enrolled factor
    And "e2e-tenant2-admin"'s factor list does not contain "e2e-admin"'s enrolled factor

  # Default deployments ship MFA dark (503); the console degrades to an honest
  # "not enabled yet" instead of an error. Any admin reaches /admin/security (it is
  # a per-user surface, not superadmin-gated).
  Scenario: the MFA console degrades honestly when the feature ships dark
    Given "e2e-admin" is logged in in their own context
    When "e2e-admin" navigates to "/admin/security"
    Then "e2e-admin" sees the "mfa-security-view" console
    And "e2e-admin" sees the MFA console dark state

  # The enabled-feature path (needs app.casdoor.mfa.enabled=true). The remove and the
  # regenerate are BOTH step-up gated: the first attempt 403s, the shared dialog
  # appears mid-action, and only satisfying it with a real authenticator code completes
  # the mutation — the exact interruption every privileged console reuses.
  Scenario: removing a factor and regenerating recovery codes each require the step-up dialog
    Given "e2e-admin" is logged in in their own context
    When "e2e-admin" enrolls and verifies a TOTP factor via the BFF
    And "e2e-admin" navigates to "/admin/security"
    Then "e2e-admin" sees the "mfa-security-view" console
    And "e2e-admin" sees their enrolled TOTP factor in the list
    When "e2e-admin" removes their TOTP factor
    Then "e2e-admin" sees the MFA step-up dialog
    When "e2e-admin" satisfies the step-up with their authenticator code
    Then "e2e-admin" no longer sees their TOTP factor in the list
    When "e2e-admin" regenerates their recovery codes
    Then "e2e-admin" sees the MFA step-up dialog
    When "e2e-admin" satisfies the step-up with their authenticator code
    Then "e2e-admin" sees a fresh set of one-time recovery codes
