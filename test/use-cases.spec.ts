// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// The sharing use cases and the rules of an earlier backend, played through
// in the example world. Every row names the expected result and the step and
// rule that decide it.

import { describe, expect, it } from 'vitest';

import { AccessContext, AccessObject, can, Subject } from '../src/index.ts';

import {
  exampleContext,
  exampleWorkflow,
  now,
  objects,
  subjects,
  unitShare,
} from './example-world.ts';

// .............................................................................
const expectDecision = (
  subject: Subject,
  action: string,
  object: AccessObject,
  ctx: AccessContext,
  expected: { allowed: boolean; step: string; rule: string },
) => {
  const decision = can(subject, action, object, ctx);
  expect({
    allowed: decision.allowed,
    step: decision.step,
    rule: decision.rule,
  }).toEqual(expected);
  expect(decision.reason.length).toBeGreaterThan(0);
  expect(decision.ref).toBe('rights-ref-1');
};

const yes = (step: string, rule: string) => ({ allowed: true, step, rule });
const no = (step: string, rule: string) => ({ allowed: false, step, rule });

const { c1, cBonn, cL, x, xK, xKoeln, t, tM1, tM2, unitKoeln } = objects;
const s = subjects;

// The release the automation writes when C1 goes to the order control
const c1ToOrders = unitShare('commission', 'c1', 'k-orders', 'write');
const c1ToClearing = unitShare('commission', 'c1', 'k-clearing', 'write');

describe('use case 1: order control', () => {
  it('1.1 the salesperson writes C1 through role and Scope', () => {
    expectDecision(
      s.salesKoeln,
      'commission.write',
      c1,
      exampleContext(),
      yes('allow', 'role'),
    );
  });

  it('1.2 the order control does not see C1 before the release', () => {
    const noBoard = exampleContext({ workflow: {} });
    expectDecision(
      s.checker,
      'commission.read',
      c1,
      noBoard,
      no('deny', 'noGrant'),
    );
    // With the board, the State hides C1 from the order control even earlier
    expectDecision(
      s.checker,
      'commission.read',
      c1,
      exampleContext(),
      no('state', 'statePolicy'),
    );
  });

  it('1.3 the admin moves C1 to the order control', () => {
    expectDecision(
      s.adminK,
      'commission.move',
      c1,
      exampleContext({ params: { to: 'orderControl' } }),
      yes('allow', 'role'),
    );
  });

  const inOrderControl = { ...c1, state: 'orderControl' };

  it('1.4 the order control writes C1 through the link release', () => {
    expectDecision(
      s.checker,
      'commission.write',
      inOrderControl,
      exampleContext({ shares: [c1ToOrders] }),
      yes('allow', 'release'),
    );
  });

  it('1.5 the branch reads C1 but does not write it at the order control', () => {
    const ctx = exampleContext({ shares: [c1ToOrders] });
    expectDecision(
      s.salesKoeln,
      'commission.read',
      inOrderControl,
      ctx,
      yes('allow', 'role'),
    );
    expectDecision(
      s.salesKoeln,
      'commission.write',
      inOrderControl,
      ctx,
      no('state', 'statePolicy'),
    );
  });

  it('1.6 a sibling branch does not read C1', () => {
    expectDecision(
      s.salesBonn,
      'commission.read',
      c1,
      exampleContext({ shares: [c1ToOrders] }),
      no('deny', 'noGrant'),
    );
  });

  it('1.7 a second checker does not write C1 while the first holds the lease', () => {
    const locked = {
      ...inOrderControl,
      lease: { userId: 'checker', expiresAt: now + 3_600_000 },
    };
    expectDecision(
      s.checker2,
      'commission.write',
      locked,
      exampleContext({ shares: [c1ToOrders] }),
      no('lock', 'locked'),
    );
    // Offline the lease is not enforced; conflicts surface at the next sync
    expectDecision(
      s.checker2,
      'commission.write',
      locked,
      exampleContext({ shares: [c1ToOrders], online: false }),
      yes('allow', 'release'),
    );
  });

  it('1.8 the order control sends C1 back', () => {
    expectDecision(
      s.checker,
      'commission.move',
      inOrderControl,
      exampleContext({ shares: [c1ToOrders], params: { to: 'branch' } }),
      yes('allow', 'release'),
    );
  });

  it('1.9 back in the branch, the release stays but the State hides C1', () => {
    const ctx = exampleContext({ shares: [c1ToOrders] });
    expectDecision(s.salesKoeln, 'commission.write', c1, ctx, yes('allow', 'role'));
    expectDecision(s.checker, 'commission.write', c1, ctx, no('state', 'statePolicy'));
  });

  it('1.10 the branch takes C1 back while the order is not printed', () => {
    expectDecision(
      s.salesKoeln,
      'commission.move',
      { ...inOrderControl, flags: { printed: false } },
      exampleContext({ shares: [c1ToOrders], params: { to: 'branch' } }),
      yes('allow', 'role'),
    );
  });

  it('1.11 the branch does not take C1 back once the order is printed', () => {
    expectDecision(
      s.salesKoeln,
      'commission.move',
      { ...inOrderControl, flags: { printed: true } },
      exampleContext({ shares: [c1ToOrders], params: { to: 'branch' } }),
      no('stateRules', 'takeBack'),
    );
  });

  it('1.12 the order control sets C1 to ordered', () => {
    expectDecision(
      s.checker,
      'commission.move',
      inOrderControl,
      exampleContext({ shares: [c1ToOrders], params: { to: 'ordered' } }),
      yes('allow', 'release'),
    );
  });

  it('1.13 nobody writes C1 once it is ordered, the admin neither', () => {
    const ordered = { ...c1, state: 'ordered' };
    const ctx = exampleContext({ shares: [c1ToOrders] });
    for (const subject of [s.adminK, s.salesKoeln, s.checker]) {
      expectDecision(
        subject,
        'commission.write',
        ordered,
        ctx,
        no('stateRules', 'readOnly'),
      );
    }
  });
});

describe('use case 2: catalog editing', () => {
  const xKToBranches = [
    unitShare('catalog', 'x-k', 'k-koeln', 'read'),
    unitShare('catalog', 'x-k', 'k-bonn', 'read'),
  ];

  it('2.1 the catalog editors write their own catalog', () => {
    expectDecision(s.editorSupplier, 'catalog.write', x, exampleContext(), yes('allow', 'role'));
  });

  it('2.2 the catalog editors may share their catalog', () => {
    expectDecision(s.editorSupplier, 'catalog.share', x, exampleContext(), yes('allow', 'role'));
  });

  it('2.3 the maintainer writes the own fork', () => {
    expectDecision(s.maintainerK, 'catalog.write', xK, exampleContext(), yes('allow', 'role'));
  });

  it('2.4 the maintainer of another Tenant does not read the fork', () => {
    expectDecision(s.maintainerL, 'catalog.read', xK, exampleContext(), no('tenant', 'otherTenant'));
  });

  it('2.5 the maintainer may share the fork', () => {
    expectDecision(s.maintainerK, 'catalog.share', xK, exampleContext(), yes('allow', 'role'));
  });

  it('2.6 the branch reads the linked catalog but does not write it', () => {
    const ctx = exampleContext({ shares: xKToBranches });
    expectDecision(s.salesKoeln, 'catalog.read', xK, ctx, yes('allow', 'release'));
    expectDecision(s.salesKoeln, 'catalog.write', xK, ctx, no('deny', 'noRight'));
  });

  it('2.7 a branch role with catalog.write changes its own fork, not the linked one', () => {
    const ctx = exampleContext({ shares: xKToBranches });
    expectDecision(s.koelnCatalog, 'catalog.write', xK, ctx, no('deny', 'noGrant'));
    expectDecision(s.koelnCatalog, 'catalog.write', xKoeln, ctx, yes('allow', 'role'));
  });

  it('2.8 a sibling branch does not read the fork of the other branch', () => {
    expectDecision(
      s.salesBonn,
      'catalog.read',
      xKoeln,
      exampleContext({ shares: xKToBranches }),
      no('deny', 'noGrant'),
    );
  });

  it('2.9 a withdrawn release closes the catalog again', () => {
    expectDecision(
      s.salesBonn,
      'catalog.read',
      xK,
      exampleContext({ shares: xKToBranches }),
      yes('allow', 'release'),
    );
    const withdrawn = [
      ...xKToBranches,
      unitShare('catalog', 'x-k', 'k-bonn', 'read', true),
    ];
    expectDecision(
      s.salesBonn,
      'catalog.read',
      xK,
      exampleContext({ shares: withdrawn }),
      no('deny', 'noGrant'),
    );
  });
});

describe('use case 3: templates across Tenants', () => {
  const linkSwitchedOn = {
    'v>m1:commission': { access: 'read', mode: 'link' },
  } as const;

  it('3.1 the head office writes its template', () => {
    expectDecision(s.headV, 'commission.write', t, exampleContext(), yes('allow', 'role'));
  });

  it('3.3 a member writes its own copy', () => {
    expectDecision(s.plannerM1, 'commission.write', tM1, exampleContext(), yes('allow', 'role'));
  });

  it('3.4 a member does not read the copy of another member', () => {
    expectDecision(s.plannerM1, 'commission.read', tM2, exampleContext(), no('tenant', 'otherTenant'));
  });

  it('3.5 a member reads the original only if read links are switched on', () => {
    expectDecision(s.plannerM1, 'commission.read', t, exampleContext(), no('tenant', 'otherTenant'));
    expectDecision(
      s.plannerM1,
      'commission.read',
      t,
      exampleContext({ unitReleases: linkSwitchedOn }),
      yes('allow', 'release'),
    );
  });

  it('3.6 a member never writes the original', () => {
    const writeLink = {
      'v>m1:commission': { access: 'write', mode: 'link' },
    } as const;
    expectDecision(
      s.plannerM1,
      'commission.write',
      t,
      exampleContext({ unitReleases: writeLink }),
      no('tenant', 'otherTenant'),
    );
  });

  it('a fork release does not open the original', () => {
    const forkOnly = {
      'v>m1:commission': { access: 'read', mode: 'fork' },
    } as const;
    expectDecision(
      s.plannerM1,
      'commission.read',
      t,
      exampleContext({ unitReleases: forkOnly }),
      no('tenant', 'otherTenant'),
    );
  });
});

describe('use case 4: support and clearing', () => {
  const branchesToSupport = {
    'k-koeln>k-support:commission': { access: 'read', mode: 'link' },
  } as const;

  it('4.1 support reads C1 through the standing release of the branch', () => {
    expectDecision(
      s.supporter,
      'commission.read',
      c1,
      exampleContext({ unitReleases: branchesToSupport }),
      yes('allow', 'release'),
    );
  });

  it('4.2 support does not write C1 through a read release', () => {
    expectDecision(
      s.supporter,
      'commission.write',
      c1,
      exampleContext({ unitReleases: branchesToSupport }),
      no('deny', 'noGrant'),
    );
  });

  it('4.3 support sees C1 only in the State support, if the board says so', () => {
    const workflow = exampleWorkflow({
      branch: { 'k-support': 'none' },
      support: { 'k-support': 'read' },
    });
    const ctx = exampleContext({ unitReleases: branchesToSupport, workflow });
    expectDecision(s.supporter, 'commission.read', c1, ctx, no('state', 'statePolicy'));
    expectDecision(
      s.supporter,
      'commission.read',
      { ...c1, state: 'support' },
      ctx,
      yes('allow', 'release'),
    );
  });

  it('4.4 support does not read a commission of another Tenant', () => {
    expectDecision(
      s.supporter,
      'commission.read',
      cL,
      exampleContext({ unitReleases: branchesToSupport }),
      no('tenant', 'otherTenant'),
    );
  });

  it('4.5 the order control moves C1 to clearing', () => {
    expectDecision(
      s.checker,
      'commission.move',
      { ...c1, state: 'orderControl' },
      exampleContext({ shares: [c1ToOrders], params: { to: 'clearing' } }),
      yes('allow', 'release'),
    );
  });

  it('4.6 a recipient does not share on', () => {
    expectDecision(
      s.checker,
      'commission.share',
      { ...c1, state: 'orderControl' },
      exampleContext({ shares: [c1ToOrders] }),
      no('deny', 'noGrant'),
    );
  });

  it('4.7 the buyer reads C1 and the master data of the branch', () => {
    const ctx = exampleContext({
      shares: [c1ToClearing],
      unitReleases: {
        'k-koeln>k-clearing:unit': { access: 'read', mode: 'link' },
      },
    });
    const inClearing = { ...c1, state: 'clearing' };
    expectDecision(s.buyer, 'commission.read', inClearing, ctx, yes('allow', 'release'));
    expectDecision(s.buyer, 'unit.read', unitKoeln, ctx, yes('allow', 'release'));
  });

  it('4.7 a release of a commission does not open the master data', () => {
    expectDecision(
      s.buyer,
      'unit.read',
      unitKoeln,
      exampleContext({ shares: [c1ToClearing] }),
      no('deny', 'noGrant'),
    );
  });

  it('4.9 clearing sets C1 to ordered if the board allows it', () => {
    expectDecision(
      s.buyer,
      'commission.move',
      { ...c1, state: 'clearing' },
      exampleContext({ shares: [c1ToClearing], params: { to: 'ordered' } }),
      yes('allow', 'release'),
    );
  });

  it('4.10 support does not read a commission of a branch without release', () => {
    expectDecision(
      s.supporter,
      'commission.read',
      cBonn,
      exampleContext({ unitReleases: branchesToSupport }),
      no('deny', 'noGrant'),
    );
  });
});

describe('use case 5: the rules of an earlier backend', () => {
  const locked = {
    ...c1,
    lease: { userId: 'koeln3', expiresAt: now + 3_600_000 },
  };

  it('5.1 the creator reads C1 with a right for own objects', () => {
    expectDecision(s.koeln1, 'commission.read', c1, exampleContext(), yes('allow', 'creator'));
  });

  it('5.2 a user of another group does not read C1', () => {
    expectDecision(s.koeln3, 'commission.read', c1, exampleContext(), no('deny', 'noGrant'));
  });

  it('5.3 a user of the same group reads C1 with the condition sameGroup', () => {
    expectDecision(s.koeln2, 'commission.read', c1, exampleContext(), yes('allow', 'sameGroup'));
  });

  it('5.4 the head of the branch reads all commissions of the branch', () => {
    expectDecision(s.headKoeln, 'commission.read', c1, exampleContext(), yes('allow', 'role'));
  });

  it('5.5 the creator without the right to read does not read C1', () => {
    expectDecision(
      s.koeln1WriteOnly,
      'commission.read',
      c1,
      exampleContext(),
      no('deny', 'noRight'),
    );
  });

  it('5.6 an admin with the Scope of the branch releases the lock', () => {
    expectDecision(s.adminKoeln, 'commission.unlock', locked, exampleContext(), yes('allow', 'role'));
  });

  it('5.7 an admin with the Scope of the Root Unit releases the lock', () => {
    expectDecision(s.adminK, 'commission.unlock', locked, exampleContext(), yes('allow', 'role'));
  });

  it('5.8 a right for own objects does not release the lock', () => {
    expectDecision(
      s.koeln1,
      'commission.unlock',
      locked,
      exampleContext(),
      no('deny', 'unlockNeedsScope'),
    );
  });

  it('5.9 support of another Tenant reads C1 only after a read link release', () => {
    expectDecision(s.vendorSupport, 'commission.read', c1, exampleContext(), no('tenant', 'otherTenant'));
    expectDecision(
      s.vendorSupport,
      'commission.read',
      c1,
      exampleContext({
        unitReleases: {
          'k-koeln>supplier:commission': { access: 'read', mode: 'link' },
        },
      }),
      yes('allow', 'release'),
    );
  });
});
