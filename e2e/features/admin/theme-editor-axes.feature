# The domain theme editor ("the theme maker": admin.routes.ts `/themes` →
# DomainThemesComponent) and the axes an operator can pick in it.
#
# hugmesh-host-shell#19 box 2 asked for "other vanta.js effect options selectable in
# the theme maker". The pages could already draw a theme-declared effect
# (`--sd-bg-effect`); hugmesh-admin-ui#21 added the control for it here, so both rows
# are live. The effect control is located by its accessible label.
#
# @offline: GET /bff/admin/themes is answered by page.route() with one domain row,
# so no backend is needed (`ng serve admin` + E2E_BASE_URL, see e2e/README.md).
@admin-ui @domain-themes
Feature: Domain theme editor — the axes an operator can pick

  @offline
  Scenario: a superadmin editing a domain's theme can pick its ramp, style and nav decoration
    Given "e2e-superadmin" has a seeded session
    And the admin-bff lists one themed domain "domain-a.example" to "e2e-superadmin"
    When "e2e-superadmin" navigates to "/themes"
    And "e2e-superadmin" opens the theme editor for "domain-a.example"
    Then the theme editor offers the "field-ramp" choice including "dawn"
    And the theme editor offers the "field-style" choice including "glass"
    And the theme editor offers the "field-decor" choice including "sparkle"

  @offline @issue:host-shell-19
  Scenario: the theme editor offers a selectable background effect axis
    Given "e2e-superadmin" has a seeded session
    And the admin-bff lists one themed domain "domain-a.example" to "e2e-superadmin"
    When "e2e-superadmin" navigates to "/themes"
    And "e2e-superadmin" opens the theme editor for "domain-a.example"
    Then the theme editor offers a background effect choice with more than one effect
