// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { Condition, RoleRight, RoleRow } from './access-data.ts';

// .............................................................................
/**
 * The rights of a role that another role does not hold, e.g. to refuse a
 * Role Assignment that grants more than the role of the one who grants it.
 *
 * A right of `held` covers a right of `granted` with the same name when its
 * condition is `none`, which reaches every object in the Scope, or when both
 * carry the same condition. `creator` and `sameGroup` never cover each other.
 * @param granted - The role that shall be granted.
 * @param held - The role that is held.
 * @returns The rights of `granted` that `held` does not cover, in their
 * order; empty when `granted` grants nothing beyond `held`.
 */
export const rightsBeyond = (
  granted: RoleRow,
  held: RoleRow,
): RoleRight[] => {
  const heldConditions = new Map<string, Set<Condition>>();
  for (const { right, condition } of held.rights) {
    let conditions = heldConditions.get(right);
    if (!conditions) {
      conditions = new Set();
      heldConditions.set(right, conditions);
    }
    conditions.add(condition ?? 'none');
  }

  return granted.rights.filter(({ right, condition }) => {
    const conditions = heldConditions.get(right);
    return !(
      conditions?.has('none') || conditions?.has(condition ?? 'none')
    );
  });
};
