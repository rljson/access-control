// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// #############################################################################
/**
 * A right or a request in the form `<objectType>.<verb>`, e.g.
 * `commission.read`.
 */
export type Action = `${string}.${string}`;

// #############################################################################
/** An action split into its object type and its verb. */
export interface ParsedAction {
  /** The full action, e.g. `commission.read`. */
  readonly name: string;

  /** The object type, e.g. `commission`. */
  readonly objectType: string;

  /** The verb, e.g. `read`. */
  readonly verb: string;
}

// .............................................................................
/** The verb that only reads. Every other verb changes something. */
export const readVerb = 'read';

// .............................................................................
/** The verb that overrides the lock another user holds on an object. */
export const unlockVerb = 'unlock';

// .............................................................................
/**
 * The verbs a release to a Principal opens, by the access of the release.
 * A release never opens `share`, `unlock`, `delete` or `admin`: a recipient
 * does not share on and does not administer what it received.
 */
export const releaseVerbs: Readonly<
  Record<'read' | 'write', readonly string[]>
> = {
  read: [readVerb],
  write: [readVerb, 'write', 'move'],
};

// .............................................................................
/**
 * Whether a release with this access opens the verb. An unknown access opens
 * nothing.
 * @param access - The access of the release, e.g. `read`.
 * @param verb - The verb, e.g. `write`.
 */
export const releaseOpens = (access: string, verb: string): boolean =>
  Object.hasOwn(releaseVerbs, access) &&
  releaseVerbs[access as keyof typeof releaseVerbs].includes(verb);

// .............................................................................
/**
 * Splits an action at its last dot into object type and verb.
 * @param action - The action, e.g. `commission.read`.
 * @returns The parsed action, or `undefined` if a part is missing.
 */
export const parseAction = (action: string): ParsedAction | undefined => {
  const dot = action.lastIndexOf('.');
  if (dot <= 0 || dot === action.length - 1) {
    return undefined;
  }
  return {
    name: action,
    objectType: action.slice(0, dot),
    verb: action.slice(dot + 1),
  };
};
