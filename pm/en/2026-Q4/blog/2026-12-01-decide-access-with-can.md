<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Decide access with can()

## Motivation

- Rljson data lives on many nodes: servers, desktop clients and browsers,
  often offline. Who may do what has to be decided the same way on each of
  them, without asking a server
- So the rights are data that synchronize like every other table, and the
  decision is one pure function every node runs on its own copy
- A refusal must be explainable: to the user, in a log, and against the
  state of the rights data it was made with
- This first version of `@rljson/access-control` provides that function,
  `can(subject, action, object, ctx)`

## Strategy

- No runtime dependencies: the package stays small enough for every node
- Everything that is not about the decision itself plugs in through small
  interfaces: the organization (`OrgResolver`), the edit history
  (`EditHistory`), boards (`WorkflowGuard`) and locks (`Guard`)
- A fixed order of checks; the first refusal wins
- Every result names the step, a stable rule code and a sentence
- Index the rights data once, so that every call only looks up
- Test with an example world and measure the time per call

## Types

- `Subject`: the user, the Unit they work in and the role chosen for the
  session; rights of several roles do not add up
- Action: `<objectType>.<verb>`, e.g. `commission.read`, parsed with
  `parseAction()`
- `AccessObject`: type, ID, Owner Unit, and optionally State, lease and
  flags
- `AccessContext`: the rights data `AccessData`, its ref, the time, online
  or offline, the resolvers and the parameters of the action
- `AccessData` takes the rows of `roles`, `roleAssignments` and `shares`;
  for every ID the last row counts, withdrawn rows are dropped

## Order of checks

```mermaid
flowchart LR
  A[action] --> T[Tenant boundary] --> R[State rules] --> L[lock]
  L --> S[State] --> Y{allow?}
  Y -->|role + Scope| OK[yes]
  Y -->|link release| OK
  Y -->|creator / sameGroup| OK
  Y -->|nothing| NO[no]
```

- Across Tenants only reading through a link release passes
- The lock check `leaseLock` is a placeholder: a running lease of another
  user blocks changes online; offline it lets them pass, and conflicts
  surface at the next sync
- The right of the chosen role is always required; a Scope, a release or
  the conditions `creator` and `sameGroup` decide which objects it reaches
- A read release opens `read`, a write release `read`, `write` and `move`;
  no release opens `share`, `unlock`, `delete` or `admin`
- `unlock` needs a role without condition whose Scope contains the Owner
  Unit

## Result

- `{ allowed, step, rule, reason, ref }`, e.g. `role editor holds
  document.write and its Scope team-a contains the Owner Unit team-a`
- 91 tests: one per rule and an example world with an order control
  board, catalogs shared between Units, templates across Tenants, support
  and clearing, and creator and group rules; coverage 100 %
- `test/can-performance.spec.ts`: about 2 µs per call over 100,000 calls
  with 100,000 releases, 10,000 role assignments and 20 roles; indexing
  takes about 50 ms. The test fails above 50 µs per call

## Open Points

- The organization resolver (Root Units, Scopes along a Unit tree,
  standing releases between Units) comes from a package of its own
- `can()` decides whether a subject may share an object, not whether the
  target of the release is allowed
- The lease is a placeholder until the lock is settled
- The package defines no Rljson table configs for its tables yet
