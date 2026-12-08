import * as Vitest from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Ui from "effect/ui";
import * as UiHtml from "effect/ui/html";
import * as UiHtmlTesting from "effect/ui/html/testing";
import * as UiTesting from "effect/ui/testing";

import * as Catalog from "../src/Catalog.ts";
import * as Stage from "../src/Stage.ts";
import * as Storybook from "../src/Storybook.ts";
import * as Vite from "../src/Vite.ts";

const CounterMessage = Ui.UiSchema.TaggedEnum({
  Incremented: {},
});

const CounterEvents = Ui.UiSchema.TaggedEnum({
  Changed: { total: Schema.Finite },
});

const Counter = UiHtml.Html.component({
  name: "Counter",
  props: Schema.Struct({
    label: Schema.String,
    step: Schema.Int,
    showBadge: Schema.Boolean,
    tone: Schema.Literals(["neutral", "accent"]),
    subtitle: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    count: Schema.Finite,
  }),
  message: CounterMessage,
  events: CounterEvents,
}).make({
  init: () => ({ count: 0 }),
  update: {
    Incremented: ($) => {
      const next = $.model.count + $.props.step;

      return $.evolve({ count: next }).emit(CounterEvents.Changed({ total: next }));
    },
  },
  view: (h, model) =>
    h.div.children(
      h.span.attr("data-label", h.props.label).children(`${h.props.label}: ${model.count}`),
      h.props.showBadge && h.span.children(h.props.tone),
      h.button.on("click", CounterMessage.Incremented()).children("Increment"),
    ),
});

const CounterCases = UiTesting.Case.make(Counter, {
  basic: {
    props: {
      label: "Clicks",
      step: 1,
      showBadge: true,
      tone: "neutral",
      subtitle: "Live counter",
    },
  },
  stepped: {
    props: {
      label: "Score",
      step: 5,
      showBadge: false,
      tone: "accent",
    },
  },
});

Vitest.describe("Stage & Storybook", () => {
  Vitest.it("round-trips URL query state cleanly", () => {
    const parsed = Storybook.parseUrlState(
      "?case=forms/Counter/basic&viewport=768px&theme=dark&isolated=1",
    );

    Vitest.expect(parsed).toEqual({
      caseId: "forms/Counter/basic",
      viewport: "768",
      theme: "dark",
      isolated: true,
    });
    Vitest.expect(Storybook.formatUrlSearch(parsed)).toBe(
      "?case=forms%2FCounter%2Fbasic&viewport=768&theme=dark&isolated=1",
    );
    Vitest.expect(
      Storybook.formatUrlSearch({
        caseId: null,
        viewport: "responsive",
        theme: "system",
        isolated: false,
      }),
    ).toBe("");
  });

  Vitest.layer(UiTesting.TestHost.layer())("Stage MessageLog tap & live setProps", (it) => {
    it.effect(
      "captures Case mount, emitted events, and live setProps updates without remounting",
      () =>
        Effect.gen(function* () {
          const caseEvents: Array<Stage.StageEvent> = [];
          const basicCase = CounterCases.basic as UiTesting.Case.Case<typeof Counter, never>;

          const fromCase = yield* Stage.withMessageLogTap(
            UiHtmlTesting.HtmlPlay.fromCase(basicCase),
            (event) => {
              caseEvents.push(event);
            },
          );

          yield* fromCase.expect(UiTesting.Locator.text("Clicks: 0")).toExist();
          yield* fromCase.click(UiHtmlTesting.HtmlLocator.role("button", { name: "Increment" }));
          yield* fromCase.expect(UiTesting.Locator.text("Clicks: 1")).toExist();

          const mounted = caseEvents.find((event) => event._tag === "Mounted");

          Vitest.expect(mounted?._tag).toBe("Mounted");
          if (mounted?._tag === "Mounted") {
            Vitest.expect(mounted.props).toEqual(CounterCases.basic.props);
          }

          const emittedEvents = caseEvents.filter(
            (event) => event._tag === "Activity" && event.item.kind === "event",
          );

          Vitest.expect(emittedEvents.length).toBeGreaterThanOrEqual(1);

          // Verify live setProps updates the mounted root in memory without losing state.
          const liveEvents: Array<Stage.StageEvent> = [];

          const livePlay = yield* Stage.withMessageLogTap(
            UiHtmlTesting.HtmlPlay.make(Counter, {
              label: "Clicks",
              step: 1,
              showBadge: true,
              tone: "neutral",
              subtitle: "Live counter",
            }),
            (event) => {
              liveEvents.push(event);
            },
          );

          yield* livePlay.click(UiHtmlTesting.HtmlLocator.role("button", { name: "Increment" }));
          yield* livePlay.expect(UiTesting.Locator.text("Clicks: 1")).toExist();

          livePlay.root.setProps({
            label: "Updated",
            step: 3,
            showBadge: true,
            tone: "accent",
            subtitle: "Edited live",
          });

          yield* livePlay.expect(UiTesting.Locator.text("Updated: 1")).toExist();
          yield* livePlay.click(UiHtmlTesting.HtmlLocator.role("button", { name: "Increment" }));
          yield* livePlay.expect(UiTesting.Locator.text("Updated: 4")).toExist();

          const propsChanged = liveEvents.find(
            (event) => event._tag === "Activity" && event.item.kind === "props-changed",
          );

          Vitest.expect(propsChanged).toBeDefined();
        }),
    );
    it.effect("drives Workbench Controls, Activity, Tabs, and Remount via HtmlPlay", () =>
      Effect.gen(function* () {
        const catalog = Catalog.fromEager({
          "/src/components/Counter.cases.ts": { CounterCases },
        });

        const stageConfig: Stage.StageRuntimeConfig = {};

        const play = yield* UiHtmlTesting.HtmlPlay.make(Storybook.Workbench, {
          catalog,
          title: "Test Storybook",
          styles: [],
          stylesheets: [],
          stageConfig,
          initialCaseId: null,
          initialViewport: "responsive",
          initialTheme: "system",
          initialIsolated: false,
          syncUrl: false,
        });

        yield* play.expect(UiTesting.Locator.text("Test Storybook")).toExist();
        yield* play.expectMount(
          Stage.IframeMount({
            caseId: "components/Counter/basic",
            remountSeq: 0,
            propsSeq: 0,
            theme: "system",
            activeCase: CounterCases.basic,
            propsOverride: CounterCases.basic.props,
            styles: [],
            stylesheets: [],
            config: stageConfig,
          }),
        );

        // Simulate Stage reporting Mounted with resolved props, then live edit via Controls.
        yield* play.mounted(
          Stage.IframeMount,
          Stage.StageEvent.Mounted({
            props: CounterCases.basic.props,
            model: { count: 0 },
          }),
        );
        yield* play.type(UiHtmlTesting.HtmlLocator.label("label"), "Live Title");
        yield* play.expectMount(
          Stage.IframeMount({
            caseId: "components/Counter/basic",
            remountSeq: 0,
            propsSeq: 1,
            theme: "system",
            activeCase: CounterCases.basic,
            propsOverride: {
              ...CounterCases.basic.props,
              label: "Live Title",
            },
            styles: [],
            stylesheets: [],
            config: stageConfig,
          }),
        );

        // Reset restores initial Mounted props.
        yield* play.click(UiHtmlTesting.HtmlLocator.role("button", { name: "Reset" }));
        yield* play.expectMount(
          Stage.IframeMount({
            caseId: "components/Counter/basic",
            remountSeq: 0,
            propsSeq: 2,
            theme: "system",
            activeCase: CounterCases.basic,
            propsOverride: CounterCases.basic.props,
            styles: [],
            stylesheets: [],
            config: stageConfig,
          }),
        );

        // Activity tab (effect/ui/kit Tabs) shows recorded events and clears cleanly.
        yield* play.mounted(
          Stage.IframeMount,
          Stage.StageEvent.Activity({
            item: {
              id: 1,
              kind: "event",
              label: "Changed",
              detail: '{"_tag":"Changed","total":1}',
              component: "Counter",
              at: 100,
            },
          }),
        );
        yield* play.click(UiHtmlTesting.HtmlLocator.role("tab", { name: /Activity/ }));
        yield* play.expect(UiTesting.Locator.text("Changed")).toExist();
        yield* play.click(UiHtmlTesting.HtmlLocator.role("button", { name: "Clear" }));
        yield* play
          .expect(UiTesting.Locator.text("Interact with the component to record activity."))
          .toExist();

        // Remount bumps remountSeq without changing selected case.
        yield* play.click(UiHtmlTesting.HtmlLocator.role("button", { name: "Remount" }));
        yield* play.expectMount(
          Stage.IframeMount({
            caseId: "components/Counter/basic",
            remountSeq: 1,
            propsSeq: 0,
            theme: "system",
            activeCase: CounterCases.basic,
            propsOverride: CounterCases.basic.props,
            styles: [],
            stylesheets: [],
            config: stageConfig,
          }),
        );
      }),
    );
  });

  Vitest.it("generates virtual Vite entry with inline CSS setup and pre HTML injection", () => {
    const plugin = Vite.plugin({
      cases: "./src/**/*.cases.ts",
      setup: ["/src/styles.css", "/src/setup.ts"],
      path: "/",
      title: "My Storybook",
    });

    const resolved = plugin.resolveId("virtual:effect-ui-storybook/entry");

    Vitest.expect(resolved).toBe("\0virtual:effect-ui-storybook/entry");
    const code = resolved !== undefined ? plugin.load(resolved) : undefined;

    Vitest.expect(code).toContain('import.meta.glob(["/src/**/*.cases.ts"])');
    Vitest.expect(code).toContain('"/src/styles.css?inline"');
    Vitest.expect(code).toContain('"/src/setup.ts"');
    Vitest.expect(code).toContain('title: "My Storybook"');

    Vitest.expect(plugin.transformIndexHtml?.order).toBe("pre");
    const transformed = plugin.transformIndexHtml?.handler("<html><body></body></html>");

    Vitest.expect(transformed).toContain("/__effect-ui-storybook/entry.js");
  });
});
