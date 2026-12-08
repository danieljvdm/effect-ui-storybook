# effect-ui-storybook

Minimal, Effect-native component workbench and story explorer built on `effect/ui` with zero external runtime dependencies.

## Features

- **`Case` as the story primitive**: Author stories directly with `Case.make` from `effect/ui/testing`. Every case runs identically in `HtmlPlay.fromCase` tests and in the browser workbench.
- **Same-origin `<iframe>` stage**: Mounts the active `Case` in memory via `BrowserCase.mount` inside a replaceable `Scope.Closeable`, keeping consumer styles isolated inside the iframe and Storybook chrome in the outer document.
- **Schema-driven Controls**: Walks `component.definition.props.ast` for native controls (boolean switch, text, number, literal union select, nested struct, optional/nullable presence toggle) with a `Schema`-validated JSON fallback and live `root.setProps` updates.
- **Activity inspector**: Taps `MessageLog` (with `MessageLog.fanoutAll` compatibility) to show emitted `events`, `Update` / `Command*` / `Failed` entries, and live `root.model()` snapshots.
- **Zero-`vite`-dependency plugin**: Works in attached dev (`path: "/__storybook"`) or standalone dev + static `vp build` (`path: "/"`).

## Quick start

Author `*.cases.ts` modules with `Case.make`:

```ts
import { Case } from "effect/ui/testing";
import { Badge } from "./Badge.ts";

export const BadgeCases = Case.make(Badge, {
  accent: {
    props: { label: "Effect UI", tone: "accent" },
  },
});
```

Wire the Vite/Vite+ plugin in `vite.config.ts`:

```ts
import * as StorybookVite from "effect-ui-storybook/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    StorybookVite.plugin({
      cases: "/src/**/*.cases.ts",
      setup: "/src/styles.css",
      path: "/__storybook", // or "/" for standalone dev + build
      title: "My Storybook",
    }),
  ],
});
```

Or mount programmatically in a browser entry:

```ts
import { Effect, Layer } from "effect";
import { Storybook } from "effect-ui-storybook";

const modules = import.meta.glob("/src/**/*.cases.ts");

Effect.runFork(
  Layer.launch(
    Storybook.layer(modules, document.getElementById("app")!, {
      title: "My Storybook",
    }),
  ),
);
```

See [packages/storybook/README.md](packages/storybook/README.md) for package API details and [examples/basic](examples/basic) for a runnable example.

## Development

```sh
vp install
vp run ready
```

See [AGENTS.md](AGENTS.md) and [docs/TOOLCHAIN.md](docs/TOOLCHAIN.md) for architecture rules and repository commands.
