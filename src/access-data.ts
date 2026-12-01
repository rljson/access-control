// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// #############################################################################
/** Who can be given rights: a user, a group or a Unit. */
export type PrincipalType = 'user' | 'group' | 'unit';

// #############################################################################
/** A Principal, named by its type and its ID. */
export interface Principal {
  /** The kind of Principal. */
  readonly type: PrincipalType;

  /** The ID of the user, group or Unit. */
  readonly id: string;
}

// #############################################################################
/**
 * Which objects a right of a role reaches.
 *
 * - `none`: every object whose Owner Unit lies in the Scope
 * - `creator`: the objects in the Scope the user created
 * - `sameGroup`: the objects in the Scope a member of a group of the user
 *   worked on
 */
export type Condition = 'none' | 'creator' | 'sameGroup';

// #############################################################################
/** A right of a role, with the condition that limits the objects it reaches. */
export interface RoleRight {
  /** The right, e.g. `commission.read`. */
  readonly right: string;

  /** The condition; missing means `none`. */
  readonly condition?: Condition;
}

// #############################################################################
/** A row of the table `roles`: a named set of rights. */
export interface RoleRow {
  /** The ID of the role. */
  readonly id: string;

  /** The display name of the role. */
  readonly name?: string;

  /** The rights of the role. */
  readonly rights: readonly RoleRight[];
}

// #############################################################################
/** A row of the table `roleAssignments`: Principal × role × Scope. */
export interface RoleAssignmentRow {
  /** The ID of the assignment. */
  readonly id: string;

  /** The kind of Principal that gets the role. */
  readonly principalType: PrincipalType;

  /** The ID of the Principal. */
  readonly principalId: string;

  /** The role. */
  readonly roleId: string;

  /** The Unit the role applies to, with its subtree. */
  readonly scopeUnit: string;

  /** `true` once the assignment is withdrawn. */
  readonly revoked?: boolean;
}

// #############################################################################
/** How an object is shared: the original (`link`) or a copy (`fork`). */
export type ShareMode = 'link' | 'fork';

// #############################################################################
/** What a release allows: reading, or reading and writing. */
export type ShareAccess = 'read' | 'write';

// #############################################################################
/** A row of the table `shares`: the release of one object to a Principal. */
export interface ShareRow {
  /** The ID of the release. */
  readonly id: string;

  /** The type of the released object. */
  readonly objectType: string;

  /** The ID of the released object. */
  readonly objectId: string;

  /** The kind of Principal that receives the release. */
  readonly principalType: PrincipalType;

  /** The ID of the Principal. */
  readonly principalId: string;

  /** What the release allows. */
  readonly access: ShareAccess;

  /** Whether the original or a copy is shared. */
  readonly mode: ShareMode;

  /** `true` once the release is withdrawn. */
  readonly revoked?: boolean;
}

// #############################################################################
/** The rows `can()` decides with. */
export interface AccessRows {
  /** The rows of `roles`. */
  readonly roles: readonly RoleRow[];

  /** The rows of `roleAssignments`. */
  readonly roleAssignments: readonly RoleAssignmentRow[];

  /** The rows of `shares`. */
  readonly shares: readonly ShareRow[];
}

// .............................................................................
/**
 * Builds the key of a Principal for lookups.
 * @param type - The kind of Principal.
 * @param id - The ID of the Principal.
 */
export const principalKey = (type: PrincipalType, id: string): string =>
  `${type}:${id}`;

// .............................................................................
/** Keeps the last row of every ID, so a newer version replaces an older one. */
const heads = <T extends { readonly id: string }>(rows: readonly T[]): T[] => {
  const byId = new Map<string, T>();
  for (const row of rows) {
    byId.set(row.id, row);
  }
  return [...byId.values()];
};

// #############################################################################
/**
 * The rights data, indexed once so that every `can()` call only looks up.
 *
 * Pass the rows of each table oldest first: for every ID the last row
 * counts, so a revoking version replaces the version it withdraws.
 */
export class AccessData {
  /**
   * Indexes the rows.
   * @param rows - The rows of the rights tables.
   */
  constructor(rows: AccessRows) {
    for (const role of heads(rows.roles)) {
      const rights = new Map<string, Set<Condition>>();
      for (const { right, condition } of role.rights) {
        let conditions = rights.get(right);
        if (!conditions) {
          conditions = new Set();
          rights.set(right, conditions);
        }
        conditions.add(condition ?? 'none');
      }
      this._roles.set(role.id, { row: role, rights });
    }

    for (const row of heads(rows.roleAssignments)) {
      if (row.revoked) continue;
      const key = `${row.roleId}|${principalKey(row.principalType, row.principalId)}`;
      push(this._assignments, key, row);
    }

    for (const row of heads(rows.shares)) {
      if (row.revoked) continue;
      push(this._shares, `${row.objectType}|${row.objectId}`, row);
    }
  }

  // ...........................................................................
  /**
   * A small rights data set: a role `editor` that reads and writes
   * `document`, assigned to the user `ada` with the Scope `unit-a`.
   * @param rows - The tables to replace.
   */
  static example(rows: Partial<AccessRows> = {}): AccessData {
    return new AccessData({
      roles: [
        {
          id: 'editor',
          name: 'Editor',
          rights: [{ right: 'document.read' }, { right: 'document.write' }],
        },
      ],
      roleAssignments: [
        {
          id: 'ra-ada',
          principalType: 'user',
          principalId: 'ada',
          roleId: 'editor',
          scopeUnit: 'unit-a',
        },
      ],
      shares: [],
      ...rows,
    });
  }

  // ...........................................................................
  /**
   * The role with this ID.
   * @param roleId - The ID of the role.
   */
  role(roleId: string): RoleRow | undefined {
    return this._roles.get(roleId)?.row;
  }

  // ...........................................................................
  /**
   * The conditions under which a role holds a right; empty if it does not.
   * @param roleId - The ID of the role.
   * @param right - The right, e.g. `commission.read`.
   */
  conditions(roleId: string, right: string): ReadonlySet<Condition> {
    return this._roles.get(roleId)?.rights.get(right) ?? noConditions;
  }

  // ...........................................................................
  /**
   * The assignments of a role to any of the Principals, not withdrawn.
   * @param roleId - The ID of the role.
   * @param principals - The Principals of the subject.
   */
  assignments(
    roleId: string,
    principals: readonly Principal[],
  ): RoleAssignmentRow[] {
    const result: RoleAssignmentRow[] = [];
    for (const principal of principals) {
      const key = `${roleId}|${principalKey(principal.type, principal.id)}`;
      const rows = this._assignments.get(key);
      if (rows) result.push(...rows);
    }
    return result;
  }

  // ...........................................................................
  /**
   * The releases of one object, not withdrawn.
   * @param objectType - The type of the object.
   * @param objectId - The ID of the object.
   */
  shares(objectType: string, objectId: string): readonly ShareRow[] {
    return this._shares.get(`${objectType}|${objectId}`) ?? noShares;
  }

  // ######################
  // Private
  // ######################

  private readonly _roles = new Map<
    string,
    { row: RoleRow; rights: Map<string, Set<Condition>> }
  >();

  private readonly _assignments = new Map<string, RoleAssignmentRow[]>();

  private readonly _shares = new Map<string, ShareRow[]>();
}

// .............................................................................
const noConditions: ReadonlySet<Condition> = new Set();
const noShares: readonly ShareRow[] = [];

// .............................................................................
const push = <T>(map: Map<string, T[]>, key: string, value: T): void => {
  const list = map.get(key);
  if (list) {
    list.push(value);
  } else {
    map.set(key, [value]);
  }
};
