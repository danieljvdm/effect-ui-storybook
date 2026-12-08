# Learning more about Effect and Effect UI

This repository uses the Effect TypeScript library and `effect/ui`.

Before writing any Effect or Effect UI code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required — especially the
`node_modules/effect/ai-docs/src/90_ui/` guides (`01_basics/LLMS.md`,
`02_composition/LLMS.md`, `08_routing/LLMS.md`, `09_server/LLMS.md`,
`10_testing/LLMS.md`, `11_kit/LLMS.md`).

If you need to learn more about particular Effect APIs and concepts that the
guides do not cover, search through the source code in `node_modules/effect/src`.

## Project command policy

Vite+ is the unified toolchain and command authority for this repository. It wraps Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task behind the `vp` CLI; Vite+ is distinct from Vite.

Run `vp help` for available commands and `vp <command> --help` for command-specific options. Documentation is available locally in `node_modules/vite-plus/docs` and online at https://viteplus.dev/guide/.

Use these repository commands:

- Install dependencies: `vp install`.
- Full handoff gate: `vp run ready`.
- Repository static checks: `vp run check`.
- Static format + lint checks: `vp check`.
- Format check: `vp fmt --check`; format fixes: `vp fmt`.
- Lint only: `vp lint`; lint fixes: `vp lint --fix`.
- Tests only: `vp test`.
- Build packages: `vp run build`.
- Other repository tasks and package scripts: `vp run <task>`.
- Toolchain or runtime troubleshooting: run `vp env doctor` and include its output when asking for help.

Do not use `bun run`, `npm run`, `pnpm run`, or `yarn run` in this repository. Do not invoke underlying tools such as `tsc`, `vitest`, `oxlint`, or `oxfmt` directly; use the Vite+ entry points above.

## Required reading

Before editing code:

1. Read `README.md`.
2. Read `docs/TOOLCHAIN.md`.
3. Read `node_modules/effect/AGENTS.md` and the relevant `node_modules/effect/ai-docs/src/90_ui/` guides before writing Effect or Effect UI code.
4. Read `.agents/skills/library-first/SKILL.md` when designing or changing public package APIs.
5. Read `.agents/skills/effect/references/cli/index.md` before creating or changing CLI or repository scripts.
6. Read `.agents/skills/testing/SKILL.md` before planning proof or adding, retaining, or removing tests.

Do not commit separate specifications, planning documents, decision registers, ADRs, roadmaps, or investigation logs to the repository.

## Non-negotiable architecture rules

1. **Effect-only, zero external runtime dependencies**: Runtime and UI modules are built exclusively on `effect` (`effect`, `effect/ui`, `effect/ui/html`, `effect/ui/kit`, `effect/ui/testing`, `effect/http`, `effect/cli`, etc.) and official `@effect/platform-*` adapters at process entrypoints. Do not introduce React, Storybook packages, or third-party UI/state dependencies.
2. Public asynchronous operations return `Effect` or `Stream`, not naked `Promise` values.
3. Expected failures remain typed in `E`; dependency requirements remain visible in `R`.
4. Effect `Schema` is the canonical source for story metadata, controls, wire messages, and persisted state.
5. Every acquired resource belongs to `Scope`. Library code must not create daemon fibers.
6. Concurrency is bounded and uses Effect structured concurrency.
7. Node or Bun platform assumptions must not enter core story or browser UI modules.

## Package dependency direction

```text
core story & schema contracts <- browser workbench UI (effect/ui) <- dev server & CLI adapters
public effect-ui-storybook modules <- consumer examples
```

Framework code lives in `packages/*`; do not create an `apps/` workspace. Runnable consumer examples live in `examples/*`, remain leaf workspaces, and import the package's public modules.

## Toolchain rules

- Bun `1.4.2` is the package manager. Use `catalog:` for shared dependencies and `workspace:*` for repository packages.
- The root catalog is the single source for the exact Effect version. Do not pin Effect independently in a package.
- Within `packages/`, Effect diagnostics require namespace imports for `effect` and `@effect/*`, such as `import * as Schema from "effect/Schema"`.
- Shared contributor skills are tracked in `.agents/skills` with provenance in each `.dev-kit-origin.json` receipt. Load exact repository skill paths linked here, including [Effect](.agents/skills/effect/SKILL.md), [library-first](.agents/skills/library-first/SKILL.md), [testing](.agents/skills/testing/SKILL.md), and [pull-requests](.agents/skills/pull-requests/SKILL.md).
- Before handoff, run `vp run ready`.

## Change discipline

- Add or update Effect `Schema` definitions before implementing new wire, control, or persisted values.
- Implement the minimum behavior the current request requires. Avoid speculative configuration or abstraction layers for hypothetical consumers.
- Do not silently widen errors to `unknown`, `Error`, or `any`.
- Do not use type assertions to cross a schema boundary.

## Testing policy

Default to no new tests or test infrastructure unless warranted by a concrete invariant, regression, or explicit user request. Load [testing](.agents/skills/testing/SKILL.md) before adding or modifying tests. For `effect/ui` components, prefer `Story`, `HtmlScene`, `Case`, and `HtmlPlay` from `effect/ui/testing` and `effect/ui/html/testing`. Run `vp run ready` before handoff.

## Public libraries & pull requests

Merging changes into a public library or publishing a release requires explicit user confirmation or unmistakable advance permission covering that repository and action. Use [pull-requests](.agents/skills/pull-requests/SKILL.md) for concise PR descriptions.
