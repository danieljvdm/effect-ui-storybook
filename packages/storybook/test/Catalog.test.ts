import * as Vitest from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as UiHtml from "effect/ui/html";
import * as UiTesting from "effect/ui/testing";

import * as Catalog from "../src/Catalog.ts";

const SampleButton = UiHtml.Html.component({
  name: "SampleButton",
  props: Schema.Struct({ label: Schema.String }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.button.children(h.props.label),
});

const SampleBadge = UiHtml.Html.component({
  name: "SampleBadge",
  props: Schema.Struct({ text: Schema.String }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.span.children(h.props.text),
});

const ButtonCases = UiTesting.Case.make(SampleButton, {
  primary: { props: { label: "Save" } },
  secondary: { props: { label: "Cancel" } },
});

const BadgeCases = UiTesting.Case.make(SampleBadge, {
  info: { props: { text: "New" } },
});

Vitest.describe("Catalog", () => {
  Vitest.it("collects eager top-level and 1-level deep Case.make records", () => {
    const catalog = Catalog.fromEager({
      standalone: ButtonCases.primary,
      grouped: BadgeCases,
      ignored: { deep: { tooDeep: ButtonCases.secondary } },
    });

    Vitest.expect(catalog.entries.map((entry) => entry.id)).toEqual([
      "SampleButton/primary",
      "SampleBadge/info",
    ]);
    Vitest.expect(catalog.errors).toEqual([]);
  });

  Vitest.it("derives folder -> component -> case hierarchy and stable deduplicated IDs", () => {
    const catalog = Catalog.fromEager({
      "/src/forms/Button.cases.ts": { ButtonCases },
      "/src/forms/ButtonDuplicate.cases.ts": { dup: ButtonCases.primary },
      "/src/display/Badge.stories.ts": { BadgeCases },
    });

    Vitest.expect(catalog.entries.map((entry) => entry.id)).toEqual([
      "forms/SampleButton/primary",
      "forms/SampleButton/secondary",
      "forms/SampleButton/primary#2",
      "display/SampleBadge/info",
    ]);

    Vitest.expect(catalog.tree.map((node) => (node._tag === "Folder" ? node.label : ""))).toEqual([
      "display",
      "forms",
    ]);

    const filtered = Catalog.filterTree(catalog.tree, "secondary");

    Vitest.expect(filtered).toHaveLength(1);
    const first = filtered[0];

    Vitest.expect(first?._tag).toBe("Folder");
    if (first?._tag === "Folder") {
      Vitest.expect(first.label).toBe("forms");
      const componentNode = first.children[0];

      Vitest.expect(componentNode?._tag).toBe("Component");
      if (componentNode?._tag === "Component") {
        Vitest.expect(componentNode.cases.map((entry) => entry.title)).toEqual(["secondary"]);
      }
    }
  });

  Vitest.it.effect("isolates per-module load failures in lazy glob maps", () =>
    Effect.gen(function* () {
      const catalog = yield* Catalog.load({
        "/src/components/Button.cases.ts": () => Promise.resolve({ ButtonCases }),
        "/src/components/Broken.cases.ts": () => Promise.reject(new Error("syntax boom")),
      });

      Vitest.expect(catalog.entries.map((entry) => entry.id)).toEqual([
        "components/SampleButton/primary",
        "components/SampleButton/secondary",
      ]);
      Vitest.expect(catalog.errors).toHaveLength(1);
      Vitest.expect(catalog.errors[0]?.modulePath).toBe("/src/components/Broken.cases.ts");
      Vitest.expect(catalog.errors[0]?.prettyCause).toContain("syntax boom");
      Vitest.expect(catalog.errorsById.has("error:/src/components/Broken.cases.ts")).toBe(true);
    }),
  );
});
