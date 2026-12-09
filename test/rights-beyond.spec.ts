// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { type RoleRight, type RoleRow, rightsBeyond } from '../src/index.ts';

const role = (...rights: RoleRight[]): RoleRow => ({ id: 'r', rights });

describe('rightsBeyond(granted, held)', () => {
  it('returns nothing when the held role holds every right', () => {
    const held = role({ right: 'doc.read' }, { right: 'doc.write' });
    expect(rightsBeyond(role({ right: 'doc.read' }), held)).toEqual([]);
    expect(rightsBeyond(held, held)).toEqual([]);
  });

  it('returns the rights the held role does not hold, in their order', () => {
    const granted = role(
      { right: 'doc.write' },
      { right: 'doc.read' },
      { right: 'doc.delete' },
    );
    expect(rightsBeyond(granted, role({ right: 'doc.read' }))).toEqual([
      { right: 'doc.write' },
      { right: 'doc.delete' },
    ]);
  });

  it('lets a right without a condition cover every condition', () => {
    const held = role({ right: 'doc.write' });
    const granted = role(
      { right: 'doc.write', condition: 'creator' },
      { right: 'doc.write', condition: 'sameGroup' },
      { right: 'doc.write', condition: 'none' },
    );
    expect(rightsBeyond(granted, held)).toEqual([]);
  });

  it('lets a condition cover only the same condition', () => {
    const held = role({ right: 'doc.write', condition: 'creator' });
    const granted = role(
      { right: 'doc.write', condition: 'creator' },
      { right: 'doc.write', condition: 'sameGroup' },
      { right: 'doc.write' },
    );
    expect(rightsBeyond(granted, held)).toEqual([
      { right: 'doc.write', condition: 'sameGroup' },
      { right: 'doc.write' },
    ]);
  });

  it('collects the conditions of a right named twice in the held role', () => {
    const held = role(
      { right: 'doc.write', condition: 'creator' },
      { right: 'doc.write', condition: 'sameGroup' },
    );
    const granted = role(
      { right: 'doc.write', condition: 'sameGroup' },
      { right: 'doc.write', condition: 'creator' },
    );
    expect(rightsBeyond(granted, held)).toEqual([]);
  });

  it('returns every right when nothing is held', () => {
    const granted = role({ right: 'doc.read' });
    expect(rightsBeyond(granted, role())).toEqual([{ right: 'doc.read' }]);
  });
});
