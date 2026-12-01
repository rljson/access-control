// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { Principal } from './access-data.ts';
import type {
  AccessContext,
  AccessObject,
  AccessRequest,
  Decision,
  DecisionStep,
  Subject,
} from './access-request.ts';
import { parseAction, readVerb, releaseVerbs, unlockVerb } from './action.ts';
import { leaseLock } from './lease-lock.ts';

// .............................................................................
/**
 * Decides whether a subject may perform an action on an object, and why.
 *
 * The checks run in a fixed order; the first refusal wins:
 *
 * 1. Tenant boundary: subject and object under the same Root Unit; across
 *    Tenants only reading through a link release
 * 2. State rules that bind everybody
 * 3. Lock
 * 4. What the State allows the subject
 * 5. Allow if the chosen role holds the right and
 *    a) its Scope contains the Owner Unit, or
 *    b) a link release names a Principal of the subject, or
 *    c) the subject created the object (condition `creator`), or
 *    d) a member of a group of the subject worked on it (condition
 *       `sameGroup`)
 * 6. Otherwise no
 *
 * The right is always required: releases and conditions only widen the set
 * of objects it reaches.
 * @param subject - Who asks.
 * @param action - What shall be done, `<objectType>.<verb>`.
 * @param object - What is accessed.
 * @param ctx - The rights data and the situation.
 * @returns Yes or no, with the step, the rule and the reason.
 */
export const can = (
  subject: Subject,
  action: string,
  object: AccessObject,
  ctx: AccessContext,
): Decision => {
  const decide = (
    allowed: boolean,
    step: DecisionStep,
    rule: string,
    reason: string,
  ): Decision => ({ allowed, step, rule, reason, ref: ctx.ref });

  // Action
  const parsed = parseAction(action);
  if (!parsed) {
    return decide(
      false,
      'action',
      'invalidAction',
      `"${action}" is no action of the form <objectType>.<verb>`,
    );
  }
  if (parsed.objectType !== object.type) {
    return decide(
      false,
      'action',
      'objectTypeMismatch',
      `${action} does not apply to an object of type ${object.type}`,
    );
  }

  const { org, data } = ctx;
  const request: AccessRequest = { subject, action: parsed, object, ctx };
  const principals = principalsOf(subject, ctx);

  // Finds a link release for the verb, per object or per Unit
  const findRelease = (verb: string): string | undefined => {
    for (const share of data.shares(object.type, object.id)) {
      if (
        share.mode === 'link' &&
        releaseVerbs[share.access].includes(verb) &&
        principals.some(
          (p) => p.type === share.principalType && p.id === share.principalId,
        )
      ) {
        return `the ${share.access} link release ${share.id} names ${share.principalType} ${share.principalId}`;
      }
    }

    const unitRelease = org.unitRelease?.(
      object.ownerUnit,
      subject.unitId,
      object.type,
    );
    if (
      unitRelease?.mode === 'link' &&
      releaseVerbs[unitRelease.access].includes(verb)
    ) {
      return `Unit ${object.ownerUnit} releases ${object.type} to Unit ${subject.unitId} for ${unitRelease.access}`;
    }

    return undefined;
  };

  // 1. Tenant boundary
  const subjectRoot = org.rootOf(subject.unitId);
  const objectRoot = org.rootOf(object.ownerUnit);
  if (subjectRoot === undefined || objectRoot === undefined) {
    const unknown = subjectRoot === undefined ? subject.unitId : object.ownerUnit;
    return decide(false, 'tenant', 'unknownUnit', `Unit ${unknown} is unknown`);
  }
  if (subjectRoot !== objectRoot) {
    if (parsed.verb !== readVerb) {
      return decide(
        false,
        'tenant',
        'otherTenant',
        `${object.type} ${object.id} belongs to the Tenant ${objectRoot}, ` +
          `the subject to ${subjectRoot}; across Tenants nothing is changed`,
      );
    }
    if (!findRelease(readVerb)) {
      return decide(
        false,
        'tenant',
        'otherTenant',
        `${object.type} ${object.id} belongs to the Tenant ${objectRoot}, ` +
          `the subject to ${subjectRoot}, and no link release crosses the boundary`,
      );
    }
  }

  // 2. State rules
  const ruleRefusal = ctx.workflow?.stateRules?.(request);
  if (ruleRefusal) {
    return decide(false, 'stateRules', ruleRefusal.rule, ruleRefusal.reason);
  }

  // 3. Lock
  const lockRefusal = (ctx.lock ?? leaseLock)(request);
  if (lockRefusal) {
    return decide(false, 'lock', lockRefusal.rule, lockRefusal.reason);
  }

  // 4. State
  const stateRefusal = ctx.workflow?.state?.(request);
  if (stateRefusal) {
    return decide(false, 'state', stateRefusal.rule, stateRefusal.reason);
  }

  // 5. Allow: the right is always required
  if (!data.role(subject.roleId)) {
    return decide(
      false,
      'deny',
      'unknownRole',
      `role ${subject.roleId} is unknown`,
    );
  }

  const conditions = data.conditions(subject.roleId, action);
  if (conditions.size === 0) {
    return decide(
      false,
      'deny',
      'noRight',
      `role ${subject.roleId} does not hold the right ${action}`,
    );
  }

  const assignments = data.assignments(subject.roleId, principals);
  if (assignments.length === 0) {
    return decide(
      false,
      'deny',
      'roleNotAssigned',
      `role ${subject.roleId} is not assigned to user ${subject.userId}, ` +
        `their groups or Unit ${subject.unitId}`,
    );
  }

  const scope = assignments.find((a) =>
    org.inScope(a.scopeUnit, object.ownerUnit),
  )?.scopeUnit;

  // 5a. Role and Scope
  if (scope !== undefined && conditions.has('none')) {
    return decide(
      true,
      'allow',
      'role',
      `role ${subject.roleId} holds ${action} and its Scope ${scope} ` +
        `contains the Owner Unit ${object.ownerUnit}`,
    );
  }

  if (parsed.verb === unlockVerb) {
    return decide(
      false,
      'deny',
      'unlockNeedsScope',
      `${action} needs role ${subject.roleId} without a condition and with ` +
        `a Scope that contains the Owner Unit ${object.ownerUnit}`,
    );
  }

  // 5b. Release
  const release = findRelease(parsed.verb);
  if (release) {
    return decide(true, 'allow', 'release', release);
  }

  // 5c. Creator
  if (
    scope !== undefined &&
    conditions.has('creator') &&
    ctx.history?.creatorOf(object) === subject.userId
  ) {
    return decide(
      true,
      'allow',
      'creator',
      `role ${subject.roleId} holds ${action} for own objects, and user ` +
        `${subject.userId} created ${object.type} ${object.id}`,
    );
  }

  // 5d. Same group
  if (scope !== undefined && conditions.has('sameGroup')) {
    const ownGroups = new Set(org.groupsOf(subject.userId));
    const participant = ctx.history
      ?.participantsOf(object)
      .find((user) => org.groupsOf(user).some((g) => ownGroups.has(g)));
    if (participant !== undefined) {
      return decide(
        true,
        'allow',
        'sameGroup',
        `role ${subject.roleId} holds ${action} for the objects of the own ` +
          `groups, and user ${participant} worked on ${object.type} ${object.id}`,
      );
    }
  }

  // 6. Otherwise no
  return decide(
    false,
    'deny',
    'noGrant',
    `role ${subject.roleId} holds ${action}, but ` +
      (scope === undefined
        ? `no Scope contains the Owner Unit ${object.ownerUnit}`
        : `its condition does not hold for ${object.type} ${object.id}`) +
      ', and no release names the subject',
  );
};

// .............................................................................
/** The Principals of a subject: the user, their groups and their Unit. */
const principalsOf = (subject: Subject, ctx: AccessContext): Principal[] => [
  { type: 'user', id: subject.userId },
  ...ctx.org.groupsOf(subject.userId).map(
    (id): Principal => ({ type: 'group', id }),
  ),
  { type: 'unit', id: subject.unitId },
];
