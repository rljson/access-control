# Changelog

## Unreleased

- `rightsBeyond(granted, held)` returns the rights of a role that another
  role does not cover; a right without a condition covers the conditions
  `creator` and `sameGroup`

## 0.1.1

- The type check resolves modules like the bundler, so the generated version
  test passes the lint

## 0.1.0

- `can(subject, action, object, ctx)` decides whether a subject may perform an
  action `<objectType>.<verb>` on an object and returns the step, the rule and a
  reason with every result
- Fixed check order, first refusal wins: Tenant boundary, State rules, lock,
  State, then allow by role and Scope, link release, or the conditions
  `creator` and `sameGroup`
- `AccessData` indexes roles, role assignments and releases once; the last row
  of every ID counts, withdrawn rows are dropped
- A release with an unknown access opens nothing (`releaseOpens()`)
- `leaseLock`, a placeholder lock check based on a lease
- Interfaces `OrgResolver`, `EditHistory`, `WorkflowGuard` and `Guard` for the
  organization, the edit history, boards and locks
- A performance test measures the time per call
