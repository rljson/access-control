// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { AccessData, principalKey, ShareRow } from '../src/index.ts';

const share: ShareRow = {
  id: 's1',
  objectType: 'document',
  objectId: 'd1',
  principalType: 'unit',
  principalId: 'unit-b',
  access: 'read',
  mode: 'link',
};

describe('AccessData', () => {
  describe('example()', () => {
    it('holds the role editor, assigned to ada for unit-a', () => {
      const data = AccessData.example();
      expect(data.role('editor')?.name).toBe('Editor');
      expect([...data.conditions('editor', 'document.write')]).toEqual([
        'none',
      ]);
      expect(
        data.assignments('editor', [{ type: 'user', id: 'ada' }]),
      ).toEqual([
        {
          id: 'ra-ada',
          principalType: 'user',
          principalId: 'ada',
          roleId: 'editor',
          scopeUnit: 'unit-a',
        },
      ]);
      expect(data.shares('document', 'd1')).toEqual([]);
    });
  });

  describe('role() and conditions()', () => {
    it('collect every condition under which a role holds a right', () => {
      const data = AccessData.example({
        roles: [
          {
            id: 'r',
            rights: [
              { right: 'document.read', condition: 'creator' },
              { right: 'document.read', condition: 'sameGroup' },
              { right: 'document.read', condition: 'creator' },
            ],
          },
        ],
      });
      expect([...data.conditions('r', 'document.read')]).toEqual([
        'creator',
        'sameGroup',
      ]);
    });

    it('know nothing of unknown roles and rights', () => {
      const data = AccessData.example();
      expect(data.role('nobody')).toBeUndefined();
      expect(data.conditions('nobody', 'document.read').size).toBe(0);
      expect(data.conditions('editor', 'document.delete').size).toBe(0);
    });

    it('take the last version of a role', () => {
      const data = AccessData.example({
        roles: [
          { id: 'r', rights: [{ right: 'document.read' }] },
          { id: 'r', rights: [{ right: 'document.write' }] },
        ],
      });
      expect(data.conditions('r', 'document.read').size).toBe(0);
      expect(data.conditions('r', 'document.write').size).toBe(1);
    });
  });

  describe('assignments()', () => {
    it('find the assignments of a role to any of the Principals', () => {
      const data = AccessData.example({
        roleAssignments: [
          {
            id: 'a1',
            principalType: 'group',
            principalId: 'team',
            roleId: 'editor',
            scopeUnit: 'unit-a',
          },
          {
            id: 'a2',
            principalType: 'unit',
            principalId: 'unit-b',
            roleId: 'editor',
            scopeUnit: 'unit-b',
          },
          {
            id: 'a3',
            principalType: 'unit',
            principalId: 'unit-b',
            roleId: 'viewer',
            scopeUnit: 'unit-b',
          },
        ],
      });
      expect(
        data
          .assignments('editor', [
            { type: 'user', id: 'ada' },
            { type: 'group', id: 'team' },
            { type: 'unit', id: 'unit-b' },
          ])
          .map((a) => a.id),
      ).toEqual(['a1', 'a2']);
    });

    it('skip a withdrawn assignment, also when an older version grants', () => {
      const granted = {
        id: 'a1',
        principalType: 'user',
        principalId: 'ada',
        roleId: 'editor',
        scopeUnit: 'unit-a',
      } as const;
      const data = AccessData.example({
        roleAssignments: [granted, { ...granted, revoked: true }],
      });
      expect(data.assignments('editor', [{ type: 'user', id: 'ada' }])).toEqual(
        [],
      );
    });
  });

  describe('shares()', () => {
    it('find the releases of an object, without the withdrawn ones', () => {
      const data = AccessData.example({
        shares: [
          share,
          { ...share, id: 's2', principalId: 'unit-c' },
          { ...share, id: 's2', principalId: 'unit-c', revoked: true },
          { ...share, id: 's3', objectId: 'd2' },
        ],
      });
      expect(data.shares('document', 'd1')).toEqual([share]);
      expect(data.shares('document', 'd2').map((s) => s.id)).toEqual(['s3']);
    });
  });
});

describe('principalKey()', () => {
  it('joins type and ID', () => {
    expect(principalKey('group', 'team')).toBe('group:team');
  });
});
