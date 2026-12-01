// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// An example world for the tests: a few Tenants with their Units, roles,
// assignments, releases and a board. The organization and the board are
// small stand-ins built from plain maps; real resolvers plug in through the
// same interfaces.

import {
  AccessContext,
  AccessData,
  AccessObject,
  AccessRequest,
  EditHistory,
  OrgResolver,
  Refusal,
  RoleAssignmentRow,
  RoleRow,
  ShareRow,
  Subject,
  UnitRelease,
  WorkflowGuard,
} from '../src/index.ts';

// .............................................................................
/** The parent of every Unit; a Unit without a parent is a Root Unit. */
export const parents: Record<string, string | undefined> = {
  k: undefined,
  'k-koeln': 'k',
  'k-bonn': 'k',
  'k-orders': 'k',
  'k-support': 'k',
  'k-clearing': 'k',
  'k-catalog': 'k',
  l: undefined,
  'l-catalog': 'l',
  supplier: undefined,
  v: undefined,
  m1: undefined,
  m2: undefined,
};

// .............................................................................
/** The groups of the users. */
export const groups: Record<string, string[]> = {
  koeln1: ['team-a'],
  koeln2: ['team-a'],
  koeln3: ['team-b'],
};

// .............................................................................
/** A stand-in for the organization, built from maps. */
export const exampleOrg = (
  unitReleases: Record<string, UnitRelease> = {},
): OrgResolver => ({
  rootOf: (unitId) => {
    if (!(unitId in parents)) return undefined;
    let unit = unitId;
    while (parents[unit] !== undefined) unit = parents[unit] as string;
    return unit;
  },
  inScope: (scopeUnit, unitId) => {
    let unit: string | undefined = unitId;
    while (unit !== undefined) {
      if (unit === scopeUnit) return true;
      unit = parents[unit];
    }
    return false;
  },
  groupsOf: (userId) => groups[userId] ?? [],
  unitRelease: (fromUnit, toUnit, objectType) =>
    unitReleases[`${fromUnit}>${toUnit}:${objectType}`],
});

// .............................................................................
const rights = (...list: string[]) => list.map((right) => ({ right }));

/** The roles of the world. */
export const roles: RoleRow[] = [
  {
    id: 'admin',
    rights: rights(
      'commission.read',
      'commission.write',
      'commission.move',
      'commission.share',
      'commission.unlock',
    ),
  },
  {
    id: 'salesperson',
    rights: rights(
      'commission.read',
      'commission.write',
      'commission.move',
      'commission.share',
      'catalog.read',
    ),
  },
  {
    id: 'orderControl',
    rights: rights(
      'commission.read',
      'commission.write',
      'commission.move',
      'commission.share',
    ),
  },
  { id: 'support', rights: rights('commission.read', 'commission.write') },
  {
    id: 'clearing',
    rights: rights('commission.read', 'commission.move', 'unit.read'),
  },
  {
    id: 'catalogMaintainer',
    rights: rights('catalog.read', 'catalog.write', 'catalog.share'),
  },
  { id: 'branchCatalog', rights: rights('catalog.read', 'catalog.write') },
  {
    id: 'ownOnly',
    rights: [
      { right: 'commission.read', condition: 'creator' },
      { right: 'commission.write', condition: 'creator' },
      { right: 'commission.unlock', condition: 'creator' },
    ],
  },
  {
    id: 'ownGroup',
    rights: [{ right: 'commission.read', condition: 'sameGroup' }],
  },
  { id: 'headOfBranch', rights: rights('commission.read') },
  {
    id: 'writeOwnOnly',
    rights: [{ right: 'commission.write', condition: 'creator' }],
  },
  { id: 'planner', rights: rights('commission.read', 'commission.write') },
];

// .............................................................................
const assign = (
  principalId: string,
  roleId: string,
  scopeUnit: string,
  principalType: RoleAssignmentRow['principalType'] = 'user',
): RoleAssignmentRow => ({
  id: `${principalId}/${roleId}/${scopeUnit}`,
  principalType,
  principalId,
  roleId,
  scopeUnit,
});

/** Who holds which role for which Scope. */
export const roleAssignments: RoleAssignmentRow[] = [
  assign('admin-k', 'admin', 'k'),
  assign('admin-koeln', 'admin', 'k-koeln'),
  assign('sales-koeln', 'salesperson', 'k-koeln'),
  assign('sales-bonn', 'salesperson', 'k-bonn'),
  assign('k-orders', 'orderControl', 'k-orders', 'unit'),
  assign('supporter', 'support', 'k-support'),
  assign('buyer', 'clearing', 'k-clearing'),
  assign('maintainer-k', 'catalogMaintainer', 'k-catalog'),
  assign('maintainer-l', 'catalogMaintainer', 'l-catalog'),
  assign('editor-supplier', 'catalogMaintainer', 'supplier'),
  assign('koeln-catalog', 'branchCatalog', 'k-koeln'),
  assign('koeln1', 'ownOnly', 'k-koeln'),
  assign('koeln1', 'writeOwnOnly', 'k-koeln'),
  assign('koeln2', 'ownGroup', 'k-koeln'),
  assign('koeln3', 'ownOnly', 'k-koeln'),
  assign('head-koeln', 'headOfBranch', 'k-koeln'),
  assign('vendor-support', 'support', 'supplier'),
  assign('head-v', 'planner', 'v'),
  assign('planner-m1', 'planner', 'm1'),
];

// .............................................................................
/**
 * A link release of one object to a Unit.
 * @param objectType - The type of the object.
 * @param objectId - The ID of the object.
 * @param unit - The receiving Unit.
 * @param access - What the release allows.
 * @param revoked - Whether the release is withdrawn.
 */
export const unitShare = (
  objectType: string,
  objectId: string,
  unit: string,
  access: ShareRow['access'],
  revoked = false,
): ShareRow => ({
  id: `${objectId}>${unit}`,
  objectType,
  objectId,
  principalType: 'unit',
  principalId: unit,
  access,
  mode: 'link',
  revoked,
});

// .............................................................................
/** The board of commissions: who sees what in which State, who moves where. */
const policies: Record<string, Record<string, 'none' | 'read' | 'write'>> = {
  branch: { 'k-orders': 'none' },
  orderControl: { 'k-koeln': 'read', 'k-orders': 'write' },
  clearing: { 'k-koeln': 'read', 'k-clearing': 'write' },
};

const moves: Record<string, string[]> = {
  'branch>orderControl': ['salesperson', 'admin'],
  'orderControl>branch': ['orderControl', 'salesperson'],
  'orderControl>ordered': ['orderControl'],
  'orderControl>clearing': ['orderControl'],
  'clearing>ordered': ['clearing'],
};

/**
 * The board: "ordered" is read-only; taking a commission back from the
 * order control is refused once the order is printed; the policies and moves
 * above decide per State.
 * @param extraPolicies - Policies that replace those of a State.
 */
export const exampleWorkflow = (
  extraPolicies: typeof policies = {},
): WorkflowGuard => ({
  stateRules: ({ action, object, ctx }: AccessRequest): Refusal | undefined => {
    if (object.state === 'ordered' && action.verb !== 'read') {
      return { rule: 'readOnly', reason: 'the State ordered is read-only' };
    }
    if (
      action.verb === 'move' &&
      object.state === 'orderControl' &&
      ctx.params?.to === 'branch' &&
      object.flags?.printed === true
    ) {
      return {
        rule: 'takeBack',
        reason: 'the order is printed and cannot be taken back',
      };
    }
    return undefined;
  },
  state: ({ subject, action, object, ctx }: AccessRequest) => {
    if (action.verb === 'move') {
      const holders = moves[`${object.state}>${String(ctx.params?.to)}`] ?? [];
      return holders.includes(subject.roleId)
        ? undefined
        : { rule: 'moveNotAllowed', reason: 'no allowed move for the role' };
    }
    const policy = { ...policies, ...extraPolicies }[object.state ?? '']?.[
      subject.unitId
    ];
    if (policy === 'none' || (policy === 'read' && action.verb !== 'read')) {
      return {
        rule: 'statePolicy',
        reason: `the State ${object.state} gives Unit ${subject.unitId} ${policy}`,
      };
    }
    return undefined;
  },
});

// .............................................................................
/** C1 was created by koeln1; koeln2 and koeln3 never touched it. */
export const exampleHistory: EditHistory = {
  creatorOf: (object) => (object.id === 'c1' ? 'koeln1' : undefined),
  participantsOf: (object) => (object.id === 'c1' ? ['koeln1'] : []),
};

// .............................................................................
/** The objects of the world. */
export const objects = {
  c1: {
    type: 'commission',
    id: 'c1',
    ownerUnit: 'k-koeln',
    state: 'branch',
  },
  cBonn: {
    type: 'commission',
    id: 'c-bonn',
    ownerUnit: 'k-bonn',
    state: 'branch',
  },
  cL: { type: 'commission', id: 'c-l', ownerUnit: 'l' },
  x: { type: 'catalog', id: 'x', ownerUnit: 'supplier' },
  xK: { type: 'catalog', id: 'x-k', ownerUnit: 'k-catalog' },
  xKoeln: { type: 'catalog', id: 'x-koeln', ownerUnit: 'k-koeln' },
  t: { type: 'commission', id: 't', ownerUnit: 'v' },
  tM1: { type: 'commission', id: 't-m1', ownerUnit: 'm1' },
  tM2: { type: 'commission', id: 't-m2', ownerUnit: 'm2' },
  unitKoeln: { type: 'unit', id: 'k-koeln', ownerUnit: 'k-koeln' },
} satisfies Record<string, AccessObject>;

// .............................................................................
/** The users of the world with their Unit and their role of the session. */
export const subjects = {
  adminK: { userId: 'admin-k', unitId: 'k', roleId: 'admin' },
  adminKoeln: { userId: 'admin-koeln', unitId: 'k-koeln', roleId: 'admin' },
  salesKoeln: {
    userId: 'sales-koeln',
    unitId: 'k-koeln',
    roleId: 'salesperson',
  },
  salesBonn: { userId: 'sales-bonn', unitId: 'k-bonn', roleId: 'salesperson' },
  checker: { userId: 'checker', unitId: 'k-orders', roleId: 'orderControl' },
  checker2: { userId: 'checker-2', unitId: 'k-orders', roleId: 'orderControl' },
  supporter: { userId: 'supporter', unitId: 'k-support', roleId: 'support' },
  buyer: { userId: 'buyer', unitId: 'k-clearing', roleId: 'clearing' },
  maintainerK: {
    userId: 'maintainer-k',
    unitId: 'k-catalog',
    roleId: 'catalogMaintainer',
  },
  maintainerL: {
    userId: 'maintainer-l',
    unitId: 'l-catalog',
    roleId: 'catalogMaintainer',
  },
  editorSupplier: {
    userId: 'editor-supplier',
    unitId: 'supplier',
    roleId: 'catalogMaintainer',
  },
  koelnCatalog: {
    userId: 'koeln-catalog',
    unitId: 'k-koeln',
    roleId: 'branchCatalog',
  },
  koeln1: { userId: 'koeln1', unitId: 'k-koeln', roleId: 'ownOnly' },
  koeln1WriteOnly: {
    userId: 'koeln1',
    unitId: 'k-koeln',
    roleId: 'writeOwnOnly',
  },
  koeln2: { userId: 'koeln2', unitId: 'k-koeln', roleId: 'ownGroup' },
  koeln3: { userId: 'koeln3', unitId: 'k-koeln', roleId: 'ownOnly' },
  headKoeln: {
    userId: 'head-koeln',
    unitId: 'k-koeln',
    roleId: 'headOfBranch',
  },
  vendorSupport: {
    userId: 'vendor-support',
    unitId: 'supplier',
    roleId: 'support',
  },
  headV: { userId: 'head-v', unitId: 'v', roleId: 'planner' },
  plannerM1: { userId: 'planner-m1', unitId: 'm1', roleId: 'planner' },
} satisfies Record<string, Subject>;

// .............................................................................
/** The time all tests decide at. */
export const now = Date.UTC(2026, 11, 1, 12);

// .............................................................................
/**
 * The context of the world.
 * @param options - What to change: releases, Unit releases, the board, the
 * connection or the params of the action.
 */
export const exampleContext = (
  options: {
    shares?: ShareRow[];
    unitReleases?: Record<string, UnitRelease>;
    workflow?: WorkflowGuard;
    online?: boolean;
    params?: Record<string, unknown>;
  } = {},
): AccessContext => ({
  data: new AccessData({
    roles,
    roleAssignments,
    shares: options.shares ?? [],
  }),
  ref: 'rights-ref-1',
  time: now,
  online: options.online ?? true,
  org: exampleOrg(options.unitReleases),
  history: exampleHistory,
  workflow: options.workflow ?? exampleWorkflow(),
  params: options.params,
});
