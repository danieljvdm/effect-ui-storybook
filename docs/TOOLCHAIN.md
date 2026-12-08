# Repository toolchain

Vite+ owns repository commands; Bun is the package manager and script runtime.
Use `vp help` and command help for options.

## Development

Run `vp install` to install dependencies and configure Git hooks.
Run `vp run ready` before handoff.

Vite+ reads the Bun version from the root `packageManager` field. In a sandbox,
pass a writable `TMPDIR` to `vp` when temporary files are needed, and set
`BUN_INSTALL_CACHE_DIR` if the default Bun cache is read-only.

`vp check` runs formatting and linting. `vp run check` also runs TypeScript and
Effect diagnostics through `@effect/tsgo` (`effect-tsgo tsrs --noEmit -p ...`)
across workspaces and root configuration, failing on both errors and warnings by
default. Keep optional dependencies enabled for its platform binaries. Include
`vp env doctor` output when reporting toolchain failures.

TypeScript remains available for editor features, and `@effect/tsgo` provides
both the Effect configuration schema and CLI typechecking. `effect/ui` requires
`strict: true` and `exactOptionalPropertyTypes: true`, both configured in
`tsconfig.base.json`.

Within `packages/`, Effect diagnostics require namespace imports for `effect`
and `@effect/*`, such as `import * as Effect from "effect/Effect"`. Examples and
repository scripts can use named imports.

Shared versions live in the root `catalog` in `package.json`. Upgrade the Effect
family together and rerun `vp install` and `vp run check`.

Shared contributor skills live in `.agents/skills` with pinned `.dev-kit-origin.json`
receipts. Keep shared copies identical to their upstream source and put
repository-specific policy in `AGENTS.md`.
