// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import {
  AccessData,
  AccessObject,
  AccessRequest,
  leaseLock,
} from '../src/index.ts';

const time = Date.UTC(2026, 0, 1);

const request = (
  options: {
    verb?: string;
    userId?: string;
    online?: boolean;
    lease?: AccessObject['lease'];
  } = {},
): AccessRequest => ({
  subject: { userId: options.userId ?? 'bob', unitId: 'u', roleId: 'r' },
  action: {
    name: `document.${options.verb ?? 'write'}`,
    objectType: 'document',
    verb: options.verb ?? 'write',
  },
  object: {
    type: 'document',
    id: 'd1',
    ownerUnit: 'u',
    lease:
      'lease' in options
        ? options.lease
        : { userId: 'ada', expiresAt: time + 1000 },
  },
  ctx: {
    data: AccessData.example(),
    time,
    online: options.online ?? true,
    org: { rootOf: () => 'u', inScope: () => true, groupsOf: () => [] },
  },
});

describe('leaseLock()', () => {
  it('refuses a change while another user holds the lease online', () => {
    expect(leaseLock(request())).toEqual({
      rule: 'locked',
      reason: 'document d1 is locked by user ada until 2026-01-01T00:00:01.000Z',
    });
  });

  it('lets pass without a lease', () => {
    expect(leaseLock(request({ lease: undefined }))).toBeUndefined();
  });

  it('lets reading and unlocking pass', () => {
    expect(leaseLock(request({ verb: 'read' }))).toBeUndefined();
    expect(leaseLock(request({ verb: 'unlock' }))).toBeUndefined();
  });

  it('lets the holder of the lease pass', () => {
    expect(leaseLock(request({ userId: 'ada' }))).toBeUndefined();
  });

  it('lets pass once the lease has expired', () => {
    expect(
      leaseLock(request({ lease: { userId: 'ada', expiresAt: time } })),
    ).toBeUndefined();
  });

  it('lets pass offline, where changes meet as conflicts at the next sync', () => {
    expect(leaseLock(request({ online: false }))).toBeUndefined();
  });
});
