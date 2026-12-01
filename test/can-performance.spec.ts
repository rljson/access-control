// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// Measures the time per can() call in a large Tenant and fails if it grows
// beyond a generous budget. The measured values are attached to the test as
// annotations.

import { performance } from 'node:perf_hooks';

import { describe, expect, it } from 'vitest';

import {
  AccessContext,
  AccessData,
  AccessObject,
  can,
  OrgResolver,
  RoleAssignmentRow,
  RoleRow,
  ShareRow,
  Subject,
} from '../src/index.ts';

// .............................................................................
const unitCount = 1_000;
const userCount = 10_000;
const objectCount = 50_000;
const shareCount = 100_000;
const roleCount = 20;
const rightsPerRole = 30;
const calls = 100_000;

// Budgets far above the measured values, so slow CI machines pass
const budgetPerCallUs = 50;
const budgetIndexMs = 2_000;

// .............................................................................
const unit = (i: number) => `unit-${i % unitCount}`;
const user = (i: number) => `user-${i % userCount}`;

const roles: RoleRow[] = Array.from({ length: roleCount }, (_, r) => ({
  id: `role-${r}`,
  rights: Array.from({ length: rightsPerRole }, (_, i) => ({
    right: `type-${i}.${i % 2 === 0 ? 'read' : 'write'}`,
    condition: r % 3 === 1 ? 'creator' : r % 3 === 2 ? 'sameGroup' : 'none',
  })),
}));

const roleAssignments: RoleAssignmentRow[] = Array.from(
  { length: userCount },
  (_, i) => ({
    id: `ra-${i}`,
    principalType: 'user',
    principalId: user(i),
    roleId: `role-${i % roleCount}`,
    scopeUnit: unit(i),
  }),
);

const shares: ShareRow[] = Array.from({ length: shareCount }, (_, i) => ({
  id: `share-${i}`,
  objectType: 'type-0',
  objectId: `object-${i % objectCount}`,
  principalType: i % 2 === 0 ? 'user' : 'unit',
  principalId: i % 2 === 0 ? user(i * 7) : unit(i * 3),
  access: i % 4 === 0 ? 'write' : 'read',
  mode: 'link',
}));

const org: OrgResolver = {
  rootOf: () => 'root',
  inScope: (scope, unitId) => scope === unitId || scope === 'root',
  groupsOf: (userId) => [`group-${userId.length % 50}`, 'all'],
};

const history = {
  creatorOf: (object: AccessObject) => user(object.id.length * 13),
  participantsOf: (object: AccessObject) => [
    user(object.id.length * 13),
    user(object.id.length * 17),
  ],
};

// .............................................................................
const requests = Array.from({ length: calls }, (_, i) => {
  const subject: Subject = {
    userId: user(i),
    unitId: unit(i),
    roleId: `role-${i % roleCount}`,
  };
  const object: AccessObject = {
    type: 'type-0',
    id: `object-${(i * 31) % objectCount}`,
    ownerUnit: unit(i % 5 === 0 ? i : i * 11),
  };
  return { subject, object };
});

describe('can() performance', () => {
  it('stays within the budget per call in a large Tenant', async ({
    annotate,
  }) => {
    const indexStart = performance.now();
    const data = new AccessData({ roles, roleAssignments, shares });
    const indexMs = performance.now() - indexStart;

    const ctx: AccessContext = { data, time: 0, online: true, org, history };

    // Warm up, then measure
    for (const { subject, object } of requests.slice(0, 5_000)) {
      can(subject, 'type-0.read', object, ctx);
    }

    let allowed = 0;
    const start = performance.now();
    for (const { subject, object } of requests) {
      if (can(subject, 'type-0.read', object, ctx).allowed) allowed++;
    }
    const perCallUs = ((performance.now() - start) * 1000) / calls;

    await annotate(
      `${perCallUs.toFixed(2)} µs per call over ${calls} calls ` +
        `(${allowed} allowed); indexing ${shareCount} releases, ` +
        `${userCount} assignments and ${roleCount} roles took ` +
        `${indexMs.toFixed(0)} ms`,
    );

    expect(allowed).toBeGreaterThan(0);
    expect(allowed).toBeLessThan(calls);
    expect(perCallUs).toBeLessThan(budgetPerCallUs);
    expect(indexMs).toBeLessThan(budgetIndexMs);
  });
});
