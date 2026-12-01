// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { AccessData, ShareAccess, ShareMode } from './access-data.ts';
import type { ParsedAction } from './action.ts';

// #############################################################################
/** Who asks: the signed-in user, the Unit they work in, the chosen role. */
export interface Subject {
  /** The ID of the user. */
  readonly userId: string;

  /** The Unit the user works in for this session. */
  readonly unitId: string;

  /** The role the user chose for this session. Rights do not add up. */
  readonly roleId: string;
}

// #############################################################################
/** The lock with an expiry (lease) a user holds on an object. */
export interface Lease {
  /** The user who holds the lease. */
  readonly userId: string;

  /** When the lease ends, in milliseconds since the epoch. */
  readonly expiresAt: number;
}

// #############################################################################
/** What is accessed. */
export interface AccessObject {
  /** The object type, e.g. `commission`. */
  readonly type: string;

  /** The ID of the object. */
  readonly id: string;

  /** The Unit the object belongs to. It never changes. */
  readonly ownerUnit: string;

  /** The State of the object, if it has one. */
  readonly state?: string;

  /** The lease on the object, if somebody holds one. */
  readonly lease?: Lease;

  /** Flags of the object the State rules may look at. */
  readonly flags?: Readonly<Record<string, unknown>>;
}

// #############################################################################
/** A standing release from one Unit to another for a whole object type. */
export interface UnitRelease {
  /** What the release allows. */
  readonly access: ShareAccess;

  /** Whether the original or a copy is shared. */
  readonly mode: ShareMode;
}

// #############################################################################
/**
 * Answers the questions about the organization: which Tenant a Unit belongs
 * to, what a Scope covers, which groups a user is in and which Units release
 * object types to each other.
 */
export interface OrgResolver {
  /**
   * The Root Unit above a Unit; `undefined` for an unknown Unit.
   * @param unitId - The Unit.
   */
  rootOf(unitId: string): string | undefined;

  /**
   * Whether a Unit lies in a Scope, i.e. is the Scope Unit or below it.
   * @param scopeUnit - The Unit of the Scope.
   * @param unitId - The Unit to check.
   */
  inScope(scopeUnit: string, unitId: string): boolean;

  /**
   * The groups a user is a member of.
   * @param userId - The user.
   */
  groupsOf(userId: string): readonly string[];

  /**
   * The standing release of an object type from one Unit to another, if
   * there is one.
   * @param fromUnit - The Owner Unit of the object.
   * @param toUnit - The Unit of the subject.
   * @param objectType - The object type.
   */
  unitRelease?(
    fromUnit: string,
    toUnit: string,
    objectType: string,
  ): UnitRelease | undefined;
}

// #############################################################################
/** Reads who created and who worked on an object from its edit history. */
export interface EditHistory {
  /**
   * The user who created the object.
   * @param object - The object.
   */
  creatorOf(object: AccessObject): string | undefined;

  /**
   * The users who changed the object, the creator included.
   * @param object - The object.
   */
  participantsOf(object: AccessObject): readonly string[];
}

// #############################################################################
/** The situation `can()` decides in. */
export interface AccessContext {
  /** The rights data. */
  readonly data: AccessData;

  /** The ref of the rights data, noted in every decision. */
  readonly ref?: string;

  /** The time of the decision, in milliseconds since the epoch. */
  readonly time: number;

  /** Whether the deciding node is connected to its hub. */
  readonly online: boolean;

  /** The organization. */
  readonly org: OrgResolver;

  /** The edit history; without it the conditions `creator` and `sameGroup` never hold. */
  readonly history?: EditHistory;

  /** The State checks; without them every State passes. */
  readonly workflow?: WorkflowGuard;

  /** The lock check; without it the placeholder `leaseLock` decides. */
  readonly lock?: Guard;

  /** Parameters of the action, e.g. the target State of a move. */
  readonly params?: Readonly<Record<string, unknown>>;
}

// #############################################################################
/** One call of `can()`, as the guards see it. */
export interface AccessRequest {
  /** Who asks. */
  readonly subject: Subject;

  /** What shall be done. */
  readonly action: ParsedAction;

  /** What is accessed. */
  readonly object: AccessObject;

  /** The situation. */
  readonly ctx: AccessContext;
}

// #############################################################################
/** Why a guard refuses. */
export interface Refusal {
  /** A short, stable code of the rule that refuses. */
  readonly rule: string;

  /** A sentence that explains the refusal. */
  readonly reason: string;
}

// #############################################################################
/** A check that refuses a request or lets it pass with `undefined`. */
export type Guard = (request: AccessRequest) => Refusal | undefined;

// #############################################################################
/** The State checks of a workflow. */
export interface WorkflowGuard {
  /** Step 2: rules that bind everybody, e.g. a read-only State. */
  readonly stateRules?: Guard;

  /** Step 4: what the State allows the subject, moves included. */
  readonly state?: Guard;
}

// #############################################################################
/** The step of the decision that settled the result. */
export type DecisionStep =
  | 'action'
  | 'tenant'
  | 'stateRules'
  | 'lock'
  | 'state'
  | 'allow'
  | 'deny';

// #############################################################################
/** The result of `can()`. */
export interface Decision {
  /** Whether the subject may perform the action. */
  readonly allowed: boolean;

  /** The step that settled the result. */
  readonly step: DecisionStep;

  /** A short, stable code of the rule that settled the result. */
  readonly rule: string;

  /** A sentence that explains the result. */
  readonly reason: string;

  /** The ref of the rights data the decision was made with. */
  readonly ref?: string;
}
