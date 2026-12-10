import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as Ui from "effect/ui";
import type * as UiHtml from "effect/ui/html";
import * as UiHtmlTesting from "effect/ui/html/testing";
import * as UiTesting from "effect/ui/testing";

import type * as Catalog from "./Catalog.ts";
import * as Controls from "./Controls.ts";

export const StageTheme = Schema.Literals(["system", "light", "dark", "grid"]);

export type StageTheme = typeof StageTheme.Type;

export const ActivityKind = Schema.Literals([
  "event",
  "update",
  "command-started",
  "command-ended",
  "command-interrupted",
  "failed",
  "layer-failed",
  "props-changed",
]);

export type ActivityKind = typeof ActivityKind.Type;

export const ActivityItem = Schema.Struct({
  id: Schema.Finite,
  kind: ActivityKind,
  label: Schema.String,
  detail: Schema.String,
  component: Schema.String,
  at: Schema.Finite,
});

export type ActivityItem = typeof ActivityItem.Type;

export const StageEvent = Ui.UiSchema.TaggedEnum({
  Mounted: {
    props: Schema.Any,
    model: Schema.Any,
  },
  Activity: {
    item: ActivityItem,
  },
  ModelSnapshot: {
    model: Schema.Any,
  },
  Failed: {
    location: Schema.String,
    prettyCause: Schema.String,
  },
});

export type StageEvent = typeof StageEvent.Type;

export type SetupHook = (document: Document) => void | Effect.Effect<void, never, Scope.Scope>;

export interface StageRuntimeConfig {
  readonly setup?: SetupHook | undefined;
  readonly layer?: Layer.Layer<never, never, never> | undefined;
}

export interface MountedCaseRoot {
  readonly path: string;
  readonly session: string;
  readonly model: () => unknown;
  readonly setProps: (props: unknown) => void;
}

export interface MountCaseOptions {
  readonly layer?: Layer.Layer<never, never, never> | undefined;
  readonly onEvent?: ((event: StageEvent) => void) | undefined;
  readonly onFailure?: ((location: string, prettyCause: string) => void) | undefined;
}

const labelOfTagged = (value: unknown, fallback: string): string => {
  if (Predicate.isObject(value) && Predicate.isString(value._tag) && value._tag.length > 0) {
    return value._tag;
  }

  return fallback;
};

export const createMessageLogTap = (
  onEvent: (event: StageEvent) => void,
  onFailure?: (location: string, prettyCause: string) => void,
): Ui.MessageLog.MessageLog => {
  let rootInstance: number | undefined;
  let seqCounter = 0;

  const nextId = (seq: number): number => {
    seqCounter += 1;

    return seq * 1000 + seqCounter;
  };

  const emitActivity = (item: ActivityItem): void => {
    onEvent(StageEvent.Activity({ item }));
  };

  return {
    enabled: true,
    record(entry) {
      switch (entry._tag) {
        case "Mounted": {
          const componentName = entry.component.definition.name;

          if (rootInstance === undefined) {
            rootInstance = entry.instance;
            onEvent(
              StageEvent.Mounted({
                props: entry.props,
                model: entry.model,
              }),
            );
            onEvent(StageEvent.ModelSnapshot({ model: entry.model }));
          }

          for (const emitted of entry.events) {
            emitActivity({
              id: nextId(entry.seq),
              kind: "event",
              label: labelOfTagged(emitted, "Event"),
              detail: Controls.formatJson(emitted),
              component: componentName,
              at: entry.at,
            });
          }

          break;
        }

        case "Update": {
          const componentName = entry.component.definition.name;

          emitActivity({
            id: nextId(entry.seq),
            kind: "update",
            label: `${labelOfTagged(entry.message, "Message")} (${entry.source._tag})`,
            detail: Controls.formatJson(entry.message),
            component: componentName,
            at: entry.at,
          });

          for (const emitted of entry.events) {
            emitActivity({
              id: nextId(entry.seq),
              kind: "event",
              label: labelOfTagged(emitted, "Event"),
              detail: Controls.formatJson(emitted),
              component: componentName,
              at: entry.at,
            });
          }

          if (rootInstance === undefined || entry.instance === rootInstance) {
            onEvent(StageEvent.ModelSnapshot({ model: entry.model }));
          }

          break;
        }

        case "PropsChanged": {
          if (rootInstance === undefined || entry.instance === rootInstance) {
            emitActivity({
              id: nextId(entry.seq),
              kind: "props-changed",
              label: "PropsChanged",
              detail: Controls.formatJson(entry.props),
              component: entry.component.definition.name,
              at: entry.at,
            });
          }

          break;
        }

        case "CommandStarted": {
          emitActivity({
            id: nextId(entry.seq),
            kind: "command-started",
            label: entry.name,
            detail: `Command started (${entry.name})`,
            component: entry.component.definition.name,
            at: entry.at,
          });

          break;
        }

        case "CommandEnded": {
          emitActivity({
            id: nextId(entry.seq),
            kind: "command-ended",
            label: entry.name,
            detail: entry.silent
              ? `Command ended silently (${entry.name})`
              : `Command ended (${entry.name})`,
            component: entry.component.definition.name,
            at: entry.at,
          });

          break;
        }

        case "CommandInterrupted": {
          emitActivity({
            id: nextId(entry.seq),
            kind: "command-interrupted",
            label: entry.name,
            detail: `Command interrupted: ${entry.reason}`,
            component: entry.component.definition.name,
            at: entry.at,
          });

          break;
        }

        case "Failed": {
          const prettyCause = Cause.pretty(entry.cause);
          const componentName = entry.component.definition.name;

          emitActivity({
            id: nextId(entry.seq),
            kind: "failed",
            label: `Failed in ${entry.in}`,
            detail: prettyCause,
            component: componentName,
            at: entry.at,
          });
          onEvent(StageEvent.Failed({ location: entry.in, prettyCause }));
          onFailure?.(entry.in, prettyCause);

          break;
        }

        case "LayerFailed": {
          const prettyCause = Cause.pretty(entry.cause);
          const componentName = entry.component.definition.name;

          emitActivity({
            id: nextId(entry.seq),
            kind: "layer-failed",
            label: "LayerFailed",
            detail: prettyCause,
            component: componentName,
            at: entry.at,
          });
          onEvent(StageEvent.Failed({ location: "layer", prettyCause }));
          onFailure?.("layer", prettyCause);

          break;
        }

        case "CommandAwaiting":
        case "CommandDropped":
        case "FetchStarted":
        case "LayerPending":
        case "LayerReady":
        case "MountEnded":
        case "MountStarted":
        case "Placed":
        case "QueryChanged":
        case "SendDropped":
        case "SessionStarted":
        case "SubscriptionStarted":
        case "SubscriptionStopped":
        case "Unmounted":
        case "Unplaced":
        case "Waiting":
          break;
      }
    },
  };
};

export const withMessageLogTap = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  onEvent: (event: StageEvent) => void,
  onFailure?: (location: string, prettyCause: string) => void,
): Effect.Effect<A, E, R> =>
  Effect.gen(function* () {
    const ambient = yield* Ui.MessageLog.MessageLog;
    const tap = createMessageLogTap(onEvent, onFailure);
    const combined = ambient.enabled ? Ui.MessageLog.fanoutAll([ambient, tap]) : tap;

    return yield* Effect.provideService(effect, Ui.MessageLog.MessageLog, combined);
  });

export const mountCase: (
  activeCase: Catalog.AnyCase,
  container: Element,
  options?: MountCaseOptions,
) => Effect.Effect<MountedCaseRoot | undefined, never, Scope.Scope> = Effect.fnUntraced(function* (
  activeCase: Catalog.AnyCase,
  container: Element,
  options?: MountCaseOptions,
) {
  const onEvent = options?.onEvent ?? (() => {});
  const onFailure = options?.onFailure;

  type MountableCase = UiTesting.Case.Case<UiTesting.Case.AnyComponent, never> & {
    readonly component: UiHtml.BrowserHost.HtmlRoot<UiHtml.Html.Elements>;
  };

  const mountable: MountableCase = activeCase as unknown as MountableCase;
  const rawMount = UiHtmlTesting.BrowserCase.mount(mountable, container);

  const withLayer =
    options?.layer !== undefined
      ? Effect.flatMap(Layer.build(options.layer), (context) => Effect.provide(rawMount, context))
      : rawMount;

  const exit = yield* Effect.exit(withMessageLogTap(withLayer, onEvent, onFailure));

  if (Exit.isFailure(exit)) {
    const prettyCause = Cause.pretty(exit.cause);

    onEvent(StageEvent.Failed({ location: "mount", prettyCause }));
    onFailure?.("mount", prettyCause);

    return undefined;
  }

  const root = exit.value as unknown as MountedCaseRoot;

  onEvent(StageEvent.ModelSnapshot({ model: root.model() }));

  return root;
});

const STAGE_BASE_CSS = `
html {
  margin: 0;
  padding: 0;
  min-height: 100%;
  font-family: "Helvetica Neue", Helvetica, "Inter", "Segoe UI", Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}
body {
  margin: 0;
  padding: 24px;
  min-height: 100vh;
  box-sizing: border-box;
  transition: background-color 120ms ease, color 120ms ease;
}
html[data-storybook-theme="system"] {
  color-scheme: light dark;
}
html[data-storybook-theme="system"] body {
  background-color: #ffffff;
  color: #111110;
}
@media (prefers-color-scheme: dark) {
  html[data-storybook-theme="system"] body {
    background-color: #141413;
    color: #ededeb;
  }
}
html[data-storybook-theme="light"] {
  color-scheme: light;
}
html[data-storybook-theme="light"] body {
  background-color: #ffffff;
  color: #111110;
}
html[data-storybook-theme="dark"] {
  color-scheme: dark;
}
html[data-storybook-theme="dark"] body {
  background-color: #141413;
  color: #ededeb;
}
html[data-storybook-theme="grid"] {
  color-scheme: light;
}
html[data-storybook-theme="grid"] body {
  background-color: #f6f6f4;
  background-image:
    linear-gradient(to right, rgba(17, 17, 16, 0.08) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(17, 17, 16, 0.08) 1px, transparent 1px),
    linear-gradient(to right, rgba(17, 17, 16, 0.035) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(17, 17, 16, 0.035) 1px, transparent 1px);
  background-size:
    64px 64px,
    64px 64px,
    8px 8px,
    8px 8px;
  background-position: 23px 23px;
  color: #111110;
}
[data-storybook-stage-error] {
  margin-top: 16px;
  padding: 2px 0 2px 14px;
  border-left: 2px solid #c4162a;
  color: #111110;
  font-family: "SF Mono", ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 18px;
  white-space: pre-wrap;
  overflow-x: auto;
}
html[data-storybook-theme="dark"] [data-storybook-stage-error] {
  border-left-color: #ff5f6d;
  color: #ededeb;
}
@media (prefers-color-scheme: dark) {
  html[data-storybook-theme="system"] [data-storybook-stage-error] {
    border-left-color: #ff5f6d;
    color: #ededeb;
  }
}
[data-storybook-stage-error-title] {
  margin-bottom: 8px;
  color: #c4162a;
  font-family: "Helvetica Neue", Helvetica, "Inter", "Segoe UI", Arial, sans-serif;
  font-size: 10px;
  font-weight: 600;
  line-height: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
html[data-storybook-theme="dark"] [data-storybook-stage-error-title] {
  color: #ff5f6d;
}
@media (prefers-color-scheme: dark) {
  html[data-storybook-theme="system"] [data-storybook-stage-error-title] {
    color: #ff5f6d;
  }
}
`;

const clearStageError = (doc: Document): void => {
  const existing = doc.querySelector("[data-storybook-stage-error]");

  existing?.remove();
};

const renderStageError = (doc: Document, location: string, prettyCause: string): void => {
  clearStageError(doc);

  const box = doc.createElement("div");

  box.setAttribute("data-storybook-stage-error", "");
  box.setAttribute("role", "alert");

  const heading = doc.createElement("div");

  heading.setAttribute("data-storybook-stage-error-title", "");
  heading.textContent = `Stage failure in ${location}`;

  const pre = doc.createElement("pre");

  pre.style.margin = "0";
  pre.style.whiteSpace = "pre-wrap";
  pre.textContent = prettyCause;

  box.append(heading, pre);
  doc.body.append(box);
};

const prepareIframeDocument = (
  iframe: HTMLIFrameElement,
  options: {
    readonly theme: StageTheme;
    readonly styles: ReadonlyArray<string>;
    readonly stylesheets: ReadonlyArray<string>;
  },
): { readonly doc: Document; readonly root: HTMLDivElement } | undefined => {
  const doc = iframe.contentDocument;

  if (doc === null) return undefined;

  doc.open();
  doc.write(
    '<!doctype html><html><head><meta charset="utf-8"></head><body><div data-storybook-stage-root></div></body></html>',
  );
  doc.close();

  doc.documentElement.setAttribute("data-storybook-theme", options.theme);

  const baseStyle = doc.createElement("style");

  baseStyle.setAttribute("data-storybook-stage-base", "");
  baseStyle.textContent = STAGE_BASE_CSS;
  doc.head.append(baseStyle);

  for (const href of options.stylesheets) {
    const link = doc.createElement("link");

    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", href);
    link.setAttribute("data-storybook-setup", "");
    doc.head.append(link);
  }

  for (const cssText of options.styles) {
    const style = doc.createElement("style");

    style.setAttribute("data-storybook-setup", "");
    style.textContent = cssText;
    doc.head.append(style);
  }

  const root = doc.querySelector("[data-storybook-stage-root]");
  const win = doc.defaultView;

  if (root === null || win === null || !(root instanceof win.HTMLDivElement)) {
    const fallback = doc.createElement("div");

    fallback.setAttribute("data-storybook-stage-root", "");
    doc.body.append(fallback);

    return { doc, root: fallback };
  }

  return { doc, root };
};

const ActiveCaseSchema = Schema.declare(
  (value): value is Catalog.AnyCase | null => value === null || UiTesting.Case.isCase(value),
);

const RuntimeConfigSchema = Schema.declare((value): value is StageRuntimeConfig =>
  Predicate.isObject(value),
);

export const StageMountArgs = Schema.Struct({
  caseId: Schema.NullOr(Schema.String),
  remountSeq: Schema.Finite,
  propsSeq: Schema.Finite,
  theme: StageTheme,
  activeCase: ActiveCaseSchema,
  propsOverride: Schema.Any,
  styles: Schema.Array(Schema.String),
  stylesheets: Schema.Array(Schema.String),
  config: RuntimeConfigSchema,
});

export type StageMountArgs = typeof StageMountArgs.Type;

export const IframeMount = Ui.Mount.makeStream(
  "StorybookStage",
  { args: StageMountArgs },
  (iframe: HTMLIFrameElement, initialArgs, changes) =>
    Stream.callback<StageEvent>(
      Effect.fnUntraced(function* (queue) {
        const prepared = prepareIframeDocument(iframe, {
          theme: initialArgs.theme,
          styles: initialArgs.styles,
          stylesheets: initialArgs.stylesheets,
        });

        if (prepared === undefined) {
          Queue.offerUnsafe(
            queue,
            StageEvent.Failed({
              location: "iframe",
              prettyCause: "Could not access same-origin iframe.contentDocument.",
            }),
          );

          return;
        }

        const { doc, root: stageRoot } = prepared;
        const setupHook = initialArgs.config.setup;

        if (setupHook !== undefined) {
          const setupEffect: Effect.Effect<void, never, Scope.Scope> = Effect.suspend(() => {
            const result = setupHook(doc);

            return Effect.isEffect(result) ? result : Effect.void;
          });

          const setupExit = yield* Effect.exit(setupEffect);

          if (Exit.isFailure(setupExit)) {
            const prettyCause = Cause.pretty(setupExit.cause);

            renderStageError(doc, "setup", prettyCause);
            Queue.offerUnsafe(queue, StageEvent.Failed({ location: "setup", prettyCause }));
          }
        }

        let currentCaseId: string | null = null;
        let currentRemountSeq = -1;
        let currentPropsSeq = -1;
        let activeScope: Scope.Closeable | undefined;
        let activeRoot: MountedCaseRoot | undefined;

        const closeActive = Effect.fnUntraced(function* () {
          const previous = activeScope;

          activeScope = undefined;
          activeRoot = undefined;

          if (previous !== undefined) {
            yield* Scope.close(previous, Exit.void);
          }

          stageRoot.textContent = "";
          clearStageError(doc);
        });

        yield* Effect.addFinalizer(() => closeActive());

        const applyArgs = Effect.fnUntraced(function* (args: StageMountArgs) {
          doc.documentElement.setAttribute("data-storybook-theme", args.theme);

          const needsMount = args.caseId !== currentCaseId || args.remountSeq !== currentRemountSeq;

          if (needsMount) {
            yield* closeActive();
            currentCaseId = args.caseId;
            currentRemountSeq = args.remountSeq;
            currentPropsSeq = args.propsSeq;

            const candidate = args.activeCase;

            if (args.caseId === null || candidate === null) {
              return;
            }

            const nextScope = yield* Scope.make();

            activeScope = nextScope;

            const mounted = yield* mountCase(candidate, stageRoot, {
              layer: args.config.layer,
              onEvent: (event) => Queue.offerUnsafe(queue, event),
              onFailure: (location, prettyCause) => renderStageError(doc, location, prettyCause),
            }).pipe(Scope.provide(nextScope));

            activeRoot = mounted;

            return;
          }

          if (args.propsSeq !== currentPropsSeq && activeRoot !== undefined) {
            currentPropsSeq = args.propsSeq;
            clearStageError(doc);
            activeRoot.setProps(args.propsOverride);
            Queue.offerUnsafe(queue, StageEvent.ModelSnapshot({ model: activeRoot.model() }));
          }
        });

        yield* Stream.runForEach(changes, applyArgs).pipe(Effect.forkScoped);
      }),
    ),
);
