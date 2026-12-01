// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { parseAction, releaseVerbs } from '../src/index.ts';

describe('parseAction()', () => {
  it('splits an action at its last dot', () => {
    expect(parseAction('commission.read')).toEqual({
      name: 'commission.read',
      objectType: 'commission',
      verb: 'read',
    });
    expect(parseAction('price.list.write')).toEqual({
      name: 'price.list.write',
      objectType: 'price.list',
      verb: 'write',
    });
  });

  it('returns undefined if the object type or the verb is missing', () => {
    expect(parseAction('read')).toBeUndefined();
    expect(parseAction('.read')).toBeUndefined();
    expect(parseAction('commission.')).toBeUndefined();
  });
});

describe('releaseVerbs', () => {
  it('opens reading for a read release and changes for a write release', () => {
    expect(releaseVerbs).toEqual({
      read: ['read'],
      write: ['read', 'write', 'move'],
    });
  });
});
