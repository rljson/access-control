// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { AccessRequest, Refusal } from './access-request.ts';
import { readVerb, unlockVerb } from './action.ts';

// .............................................................................
/**
 * The placeholder lock check: a lease of another user blocks every change
 * while it runs and the node is online. Reading and `unlock` are never
 * blocked. Offline the lease is not enforced; concurrent changes surface as
 * conflicts when the node syncs again.
 * @param request - The request.
 * @returns A refusal, or `undefined` if the lock lets the request pass.
 */
export const leaseLock = ({
  subject,
  action,
  object,
  ctx,
}: AccessRequest): Refusal | undefined => {
  const lease = object.lease;
  if (
    !lease ||
    action.verb === readVerb ||
    action.verb === unlockVerb ||
    lease.userId === subject.userId ||
    lease.expiresAt <= ctx.time ||
    !ctx.online
  ) {
    return undefined;
  }

  return {
    rule: 'locked',
    reason:
      `${object.type} ${object.id} is locked by user ${lease.userId} ` +
      `until ${new Date(lease.expiresAt).toISOString()}`,
  };
};
