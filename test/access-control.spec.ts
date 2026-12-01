// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { AccessControl } from '../src/access-control.ts';

describe('AccessControl', () => {
  it('greets with the greeting', () => {
    expect(new AccessControl('Hi').greet('Ada')).toBe('Hi, Ada!');
  });

  it('example() greets with Hello', () => {
    expect(AccessControl.example().greet('Ada')).toBe('Hello, Ada!');
    expect(AccessControl.example({ greeting: 'Hey' }).greeting).toBe('Hey');
  });
});
