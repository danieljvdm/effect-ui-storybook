# effect-ui-storybook

Effect-native component workbench built on `effect/ui`, `effect/ui/html`, `effect/ui/kit`, and `effect/ui/testing` with zero external runtime dependencies.

## Public modules

- `effect-ui-storybook` — Namespace re-exports (`Catalog`, `Controls`, `Stage`, `Storybook`, `Vite`).
- `effect-ui-storybook/Catalog` — Collects `Case.isCase` exports from eager arrays/records or lazy `import.meta.glob` maps, builds a collapsible `folder -> component -> case` tree, and isolates per-module load failures.
- `effect-ui-storybook/Controls` — Pure `SchemaAST` control descriptor builder (`Boolean`, `String`, `Number`, `Select`, `Struct`, `Json`) plus `Schema` decode and path update helpers.
- `effect-ui-storybook/Stage` — Same-origin `<iframe>` `Mount`, `Scope.Closeable` case lifecycle, `BrowserCase.mount`, `MessageLog` tap, live `setProps`, and `Cause.pretty` error rendering.
- `effect-ui-storybook/Storybook` — Workbench `Html.component`, `Storybook.mount(source, container, options?)`, `Storybook.layer(...)`, and URL query state helpers.
- `effect-ui-storybook/Vite` (alias `effect-ui-storybook/vite`) — Zero-`vite`-dependency structural Vite/Vite+ plugin (`plugin({ cases, setup?, path?, title? })`).

## Usage

### With Vite / Vite+

```ts
import * as StorybookVite from "effect-ui-storybook/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    StorybookVite.plugin({
      cases: "/src/**/*.{cases,stories}.ts",
      setup: "/src/styles.css",
      path: "/__storybook",
      title: "Component Storybook",
    }),
  ],
});
```

- Set `path: "/__storybook"` (default) to attach Storybook alongside an existing app in `vp dev`.
- Set `path: "/"` to run standalone in `vp dev` and emit a static bundle with `vp build`.
- CSS paths passed to `setup` are imported with `?inline` and injected into the stage iframe's `<head>` so consumer styles never leak into Storybook chrome. JS/TS setup modules may export `styles`, `stylesheets`, `setup(document)` (or default function), and/or a shared `layer`.

### Programmatic mounting

```ts
import { Effect, Layer } from "effect";
import { Storybook } from "effect-ui-storybook";

const modules = import.meta.glob("/src/**/*.cases.ts");

Effect.runFork(
  Layer.launch(
    Storybook.layer(modules, document.getElementById("root")!, {
      title: "Component Storybook",
    }),
  ),
);
```
