import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { adopt } from "alchemy/AdoptPolicy";
import { Config, Effect, Path } from "effect";

const stateWorkerName =
  process.env.ALCHEMY_STATE_WORKER && process.env.ALCHEMY_STATE_WORKER.length > 0
    ? process.env.ALCHEMY_STATE_WORKER
    : "alchemy-state-store-effect-ui-storybook";

export default Alchemy.Stack(
  "EffectUiStorybookDemo",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state({ workerName: stateWorkerName }),
  },
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const rootDir = yield* path.fromFileUrl(new URL("../", import.meta.url)).pipe(Effect.orDie);

    const hostname = yield* Config.NonEmptyString("APP_HOSTNAME").pipe(
      Config.withDefault("storybook.danvdm.com"),
    );

    const demo = yield* Cloudflare.Website.StaticSite("Demo", {
      name: "effect-ui-storybook-demo",
      command: "vp run build",
      cwd: rootDir,
      outdir: "examples/basic/dist",
      domain: { name: hostname },
      workersDev: false,
      observability: { enabled: true },
      assets: {
        notFoundHandling: "single-page-application",
      },
      memo: {
        include: [
          "packages/storybook/src/**",
          "examples/basic/src/**",
          "examples/basic/index.html",
          "examples/basic/vite.config.ts",
        ],
        lockfile: true,
      },
    }).pipe(adopt(true));

    return {
      workerName: demo.workerName,
      url: demo.url,
    };
  }),
);
