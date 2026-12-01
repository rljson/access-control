// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import {
  AccessContext,
  AccessData,
  AccessObject,
  can,
  OrgResolver,
  ShareRow,
  Subject,
} from '../src/index.ts';

// .............................................................................
const org: OrgResolver = {
  rootOf: (unit) =>
    ({ 'unit-a': 'unit-a', 'unit-a-1': 'unit-a', 'unit-b': 'unit-b' })[unit],
  inScope: (scope, unit) =>
    unit === scope || (scope === 'unit-a' && unit === 'unit-a-1'),
  groupsOf: (user) => (user === 'ada' || user === 'bob' ? ['team'] : []),
};

const ada: Subject = { userId: 'ada', unitId: 'unit-a', roleId: 'editor' };
const doc: AccessObject = { type: 'document', id: 'd1', ownerUnit: 'unit-a-1' };

const ctx = (options: Partial<AccessContext> = {}): AccessContext => ({
  data: AccessData.example(),
  time: 0,
  online: true,
  org,
  ...options,
});

const share = (row: Partial<ShareRow>): ShareRow => ({
  id: 's1',
  objectType: 'document',
  objectId: 'd1',
  principalType: 'user',
  principalId: 'cleo',
  access: 'write',
  mode: 'link',
  ...row,
});

// A user of unit-a whose role editor has the Scope unit-b only
const cleo: Subject = { userId: 'cleo', unitId: 'unit-a', roleId: 'editor' };
const cleoData = (shares: ShareRow[]) =>
  AccessData.example({
    roleAssignments: [
      {
        id: 'ra-cleo',
        principalType: 'user',
        principalId: 'cleo',
        roleId: 'editor',
        scopeUnit: 'unit-b',
      },
    ],
    shares,
  });

describe('can()', () => {
  it('allows by role and Scope and names the ref of the rights data', () => {
    expect(can(ada, 'document.write', doc, ctx({ ref: 'r1' }))).toEqual({
      allowed: true,
      step: 'allow',
      rule: 'role',
      reason:
        'role editor holds document.write and its Scope unit-a contains ' +
        'the Owner Unit unit-a-1',
      ref: 'r1',
    });
  });

  describe('refuses a malformed action', () => {
    it.each(['read', '.read', 'document.', ''])('"%s"', (action) => {
      expect(can(ada, action, doc, ctx())).toMatchObject({
        allowed: false,
        step: 'action',
        rule: 'invalidAction',
      });
    });
  });

  it('refuses an action of another object type', () => {
    expect(can(ada, 'catalog.read', doc, ctx())).toMatchObject({
      allowed: false,
      step: 'action',
      rule: 'objectTypeMismatch',
    });
  });

  it('refuses an unknown Unit of the subject or the object', () => {
    expect(can({ ...ada, unitId: 'x' }, 'document.read', doc, ctx())).toEqual({
      allowed: false,
      step: 'tenant',
      rule: 'unknownUnit',
      reason: 'Unit x is unknown',
      ref: undefined,
    });
    expect(
      can(ada, 'document.read', { ...doc, ownerUnit: 'y' }, ctx()),
    ).toMatchObject({ rule: 'unknownUnit', reason: 'Unit y is unknown' });
  });

  it('refuses across Tenants if the organization knows no Unit releases', () => {
    expect(
      can(ada, 'document.read', { ...doc, ownerUnit: 'unit-b' }, ctx()),
    ).toMatchObject({ allowed: false, step: 'tenant', rule: 'otherTenant' });
  });

  it('refuses an unknown role', () => {
    expect(
      can({ ...ada, roleId: 'nobody' }, 'document.read', doc, ctx()),
    ).toMatchObject({ allowed: false, step: 'deny', rule: 'unknownRole' });
  });

  it('refuses a role that is not assigned to the subject', () => {
    expect(
      can({ ...ada, userId: 'bob' }, 'document.read', doc, ctx()),
    ).toMatchObject({ allowed: false, step: 'deny', rule: 'roleNotAssigned' });
  });

  it('takes the role from an assignment to a group or to the Unit', () => {
    for (const [principalType, principalId] of [
      ['group', 'team'],
      ['unit', 'unit-a'],
    ] as const) {
      const data = AccessData.example({
        roleAssignments: [
          {
            id: 'ra',
            principalType,
            principalId,
            roleId: 'editor',
            scopeUnit: 'unit-a',
          },
        ],
      });
      expect(
        can({ ...ada, userId: 'bob' }, 'document.read', doc, ctx({ data })),
      ).toMatchObject({ allowed: true, rule: 'role' });
    }
  });

  it('asks a lock guard of its own instead of the lease', () => {
    const lock = () => ({ rule: 'custom', reason: 'always locked' });
    expect(can(ada, 'document.read', doc, ctx({ lock }))).toEqual({
      allowed: false,
      step: 'lock',
      rule: 'custom',
      reason: 'always locked',
      ref: undefined,
    });
  });

  it('passes the request to the guards', () => {
    const seen: unknown[] = [];
    const guard = (request: unknown) => {
      seen.push(request);
      return undefined;
    };
    const context = ctx({ workflow: { stateRules: guard, state: guard } });
    can(ada, 'document.read', doc, context);
    const request = {
      subject: ada,
      action: { name: 'document.read', objectType: 'document', verb: 'read' },
      object: doc,
      ctx: context,
    };
    expect(seen).toEqual([request, request]);
  });

  describe('releases', () => {
    it('allow through a release to the user', () => {
      const data = cleoData([share({})]);
      expect(can(cleo, 'document.write', doc, ctx({ data }))).toMatchObject({
        allowed: true,
        rule: 'release',
        reason: 'the write link release s1 names user cleo',
      });
    });

    it('allow through a release to a group of the user', () => {
      const data = AccessData.example({
        roleAssignments: [
          {
            id: 'ra',
            principalType: 'user',
            principalId: 'bob',
            roleId: 'editor',
            scopeUnit: 'unit-b',
          },
        ],
        shares: [share({ principalType: 'group', principalId: 'team' })],
      });
      expect(
        can({ ...ada, userId: 'bob' }, 'document.read', doc, ctx({ data })),
      ).toMatchObject({ allowed: true, rule: 'release' });
    });

    it('ignore fork releases, too weak releases and other Principals', () => {
      for (const row of [
        share({ mode: 'fork' }),
        share({ access: 'read' }),
        share({ principalId: 'dan' }),
        share({ principalType: 'group' }),
      ]) {
        const data = cleoData([row]);
        expect(can(cleo, 'document.write', doc, ctx({ data }))).toMatchObject({
          allowed: false,
          rule: 'noGrant',
          reason:
            'role editor holds document.write, but no Scope contains the ' +
            'Owner Unit unit-a-1, and no release names the subject',
        });
      }
    });

    it('open nothing if their access is unknown', () => {
      const data = cleoData([share({ access: 'admin' as ShareRow['access'] })]);
      const withRelease: OrgResolver = {
        ...org,
        unitRelease: () => ({
          access: 'constructor' as ShareRow['access'],
          mode: 'link',
        }),
      };
      expect(
        can(cleo, 'document.read', doc, ctx({ data, org: withRelease })),
      ).toMatchObject({ allowed: false, rule: 'noGrant' });
    });

    it('never open share, unlock or delete', () => {
      const data = AccessData.example({
        roles: [
          {
            id: 'editor',
            rights: [
              { right: 'document.share' },
              { right: 'document.delete' },
              { right: 'document.unlock' },
            ],
          },
        ],
        roleAssignments: cleoData([]).assignments('editor', [
          { type: 'user', id: 'cleo' },
        ]),
        shares: [share({})],
      });
      expect(can(cleo, 'document.share', doc, ctx({ data }))).toMatchObject({
        rule: 'noGrant',
      });
      expect(can(cleo, 'document.delete', doc, ctx({ data }))).toMatchObject({
        rule: 'noGrant',
      });
      expect(can(cleo, 'document.unlock', doc, ctx({ data }))).toMatchObject({
        rule: 'unlockNeedsScope',
      });
    });

    it('allow through a link release between Units', () => {
      const data = cleoData([]);
      const withRelease: OrgResolver = {
        ...org,
        unitRelease: (from, to, type) =>
          from === 'unit-a-1' && to === 'unit-a' && type === 'document'
            ? { access: 'write', mode: 'link' }
            : undefined,
      };
      expect(
        can(cleo, 'document.write', doc, ctx({ data, org: withRelease })),
      ).toMatchObject({
        allowed: true,
        rule: 'release',
        reason: 'Unit unit-a-1 releases document to Unit unit-a for write',
      });
    });
  });

  describe('conditions', () => {
    const conditional = (condition: 'creator' | 'sameGroup') =>
      AccessData.example({
        roles: [
          { id: 'editor', rights: [{ right: 'document.read', condition }] },
        ],
      });

    const history = (creator: string, participants: string[]) => ({
      creatorOf: () => creator,
      participantsOf: () => participants,
    });

    it('never hold without an edit history', () => {
      for (const condition of ['creator', 'sameGroup'] as const) {
        const data = conditional(condition);
        expect(can(ada, 'document.read', doc, ctx({ data }))).toMatchObject({
          allowed: false,
          rule: 'noGrant',
          reason:
            'role editor holds document.read, but its condition does not ' +
            'hold for document d1, and no release names the subject',
        });
      }
    });

    it('allow the creator', () => {
      const data = conditional('creator');
      expect(
        can(ada, 'document.read', doc, ctx({ data, history: history('ada', []) })),
      ).toMatchObject({ allowed: true, rule: 'creator' });
    });

    it('allow a user whose group worked on the object', () => {
      const data = conditional('sameGroup');
      expect(
        can(
          ada,
          'document.read',
          doc,
          ctx({ data, history: history('cleo', ['cleo', 'bob']) }),
        ),
      ).toMatchObject({
        allowed: true,
        rule: 'sameGroup',
        reason:
          'role editor holds document.read for the objects of the own ' +
          'groups, and user bob worked on document d1',
      });
    });

    it('apply only within the Scope', () => {
      const data = AccessData.example({
        roles: [
          {
            id: 'editor',
            rights: [
              { right: 'document.read', condition: 'creator' },
              { right: 'document.read', condition: 'sameGroup' },
            ],
          },
        ],
      });
      expect(
        can(
          ada,
          'document.read',
          { ...doc, ownerUnit: 'unit-b' },
          ctx({
            data,
            history: history('ada', ['ada']),
            org: { ...org, rootOf: () => 'unit-a' },
          }),
        ),
      ).toMatchObject({ allowed: false, rule: 'noGrant' });
    });
  });
});
