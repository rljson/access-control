<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# List the rights a role does not cover

## Motivation

- A role is a set of rights, each with an optional condition: `none`
  reaches every object in the Scope, `creator` and `sameGroup` only some
- Whoever grants a role needs to know whether it holds more than another
  role, e.g. the role of the one who grants it
- Comparing rights by name alone is wrong: `commission.write` with the
  condition `creator` reaches less than `commission.write` without one

## Strategy

- A pure function next to `can()`, without the rights data or the
  organization: it compares two `RoleRow`s
- It returns the rights that are not covered instead of a yes or no, so a
  caller can name them in a refusal

## The function

```ts
rightsBeyond(granted: RoleRow, held: RoleRow): RoleRight[]
```

- A right of `held` covers a right of `granted` with the same name when
  its condition is `none`, or when both carry the same condition
- `creator` and `sameGroup` never cover each other
- A right named twice in `held`, with different conditions, covers both
- The result keeps the order of `granted`; empty means `granted` reaches
  nothing beyond `held`

| `held` | `granted` | Beyond |
| --- | --- | --- |
| `doc.write` | `doc.write (creator)` | – |
| `doc.write (creator)` | `doc.write` | `doc.write` |
| `doc.write (creator)` | `doc.write (sameGroup)` | `doc.write (sameGroup)` |
| `doc.read` | `doc.read`, `doc.delete` | `doc.delete` |

## Tests

- `test/rights-beyond.spec.ts`: held roles that cover everything, rights
  not held, conditions covered by `none`, conditions that cover only
  themselves, a right named twice, an empty role
- 98 tests, coverage stays at 100 percent

## Result

- `rightsBeyond` is exported from the package index; the README describes
  it under How it works
- `can()` is unchanged

## Open Points

- The function compares rights only; whether the Scope of a grant lies in
  the Scope of the one who grants is still a question of `can()`
