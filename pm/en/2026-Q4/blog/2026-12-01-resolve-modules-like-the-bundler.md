<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Resolve modules like the bundler

## Motivation

- The release of 0.1.0 added a generated version file and its test,
  `test/access_control_version.spec.ts`
- The test imports `../src/access_control_version` without a file
  extension. The type check of the lint (`tsc --noEmit`) ran with
  `moduleResolution: nodenext`, which requires the extension (TS2835), so
  `pnpm test` failed on `main`

## Strategy

- Keep the generated files untouched: they are rewritten by the release
- Let the type check resolve modules the way the build does: the package
  is built with vite, a bundler

## Implementation

- `tsconfig.json`: `"module": "ESNext"` and `"moduleResolution": "bundler"`
  instead of `NodeNext` and `nodenext`
- Imports with `.ts` keep working (`allowImportingTsExtensions` with
  `noEmit`), imports without an extension work as well
- No change to the code or the published output

## Result

- Lint and all 92 tests pass again, coverage 100 %

## Open Points

- None in this repo
