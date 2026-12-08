import * as Vitest from "@effect/vitest";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import * as Controls from "../src/Controls.ts";

Vitest.describe("Controls", () => {
  Vitest.it(
    "maps primitive, literal union, struct, optional/nullable, and JSON fallback ASTs",
    () => {
      const Props = Schema.Struct({
        enabled: Schema.Boolean,
        label: Schema.String,
        count: Schema.Int,
        ratio: Schema.Finite,
        tone: Schema.Literals(["primary", "secondary", "danger"]),
        optionalNote: Schema.optional(Schema.String),
        optionalKeyNote: Schema.optionalKey(Schema.String),
        nullableCount: Schema.NullOr(Schema.Finite),
        nested: Schema.Struct({
          title: Schema.String,
          pinned: Schema.Boolean,
        }),
        tags: Schema.Array(Schema.String),
        metadata: Schema.Record(Schema.String, Schema.Finite),
        transformed: Schema.FiniteFromString,
        complexUnion: Schema.Union([Schema.String, Schema.Finite]),
      });

      const descriptors = Controls.describeProps(Props);
      const byName = new Map(descriptors.map((item) => [item.name, item]));

      Vitest.expect(byName.get("enabled")?._tag).toBe("Boolean");
      Vitest.expect(byName.get("label")?._tag).toBe("String");

      const count = byName.get("count");

      Vitest.expect(count?._tag).toBe("Number");
      if (count?._tag === "Number") {
        Vitest.expect(count.integer).toBe(true);
      }

      const ratio = byName.get("ratio");

      Vitest.expect(ratio?._tag).toBe("Number");
      if (ratio?._tag === "Number") {
        Vitest.expect(ratio.integer).toBe(false);
      }

      const tone = byName.get("tone");

      Vitest.expect(tone?._tag).toBe("Select");
      if (tone?._tag === "Select") {
        Vitest.expect(tone.options.map((opt) => opt.value)).toEqual([
          "primary",
          "secondary",
          "danger",
        ]);
      }

      const optionalNote = byName.get("optionalNote");

      Vitest.expect(optionalNote?._tag).toBe("String");
      Vitest.expect(optionalNote?.presence.optionalKey).toBe(true);
      Vitest.expect(optionalNote?.presence.allowsUndefined).toBe(true);

      const optionalKeyNote = byName.get("optionalKeyNote");

      Vitest.expect(optionalKeyNote?._tag).toBe("String");
      Vitest.expect(optionalKeyNote?.presence.optionalKey).toBe(true);
      Vitest.expect(optionalKeyNote?.presence.allowsUndefined).toBe(false);

      const nullableCount = byName.get("nullableCount");

      Vitest.expect(nullableCount?._tag).toBe("Number");
      Vitest.expect(nullableCount?.presence.allowsNull).toBe(true);

      const nested = byName.get("nested");

      Vitest.expect(nested?._tag).toBe("Struct");
      if (nested?._tag === "Struct") {
        Vitest.expect(nested.fields.map((field) => [field.name, field._tag, field.path])).toEqual([
          ["title", "String", ["nested", "title"]],
          ["pinned", "Boolean", ["nested", "pinned"]],
        ]);
      }

      Vitest.expect(byName.get("tags")?._tag).toBe("Json");
      Vitest.expect(byName.get("metadata")?._tag).toBe("Json");
      Vitest.expect(byName.get("transformed")?._tag).toBe("Json");
      Vitest.expect(byName.get("complexUnion")?._tag).toBe("Json");
    },
  );

  Vitest.it("handles empty structs and recursive suspended schemas safely", () => {
    Vitest.expect(Controls.describeProps(Schema.Struct({}))).toEqual([]);

    interface Tree {
      readonly name: string;
      readonly child?: Tree | undefined;
    }

    const TreeSchema: Schema.Codec<Tree> = Schema.Struct({
      name: Schema.String,
      child: Schema.optional(Schema.suspend(() => TreeSchema)),
    });

    const descriptors = Controls.describeProps(TreeSchema);
    const child = descriptors.find((item) => item.name === "child");

    Vitest.expect(child?._tag).toBe("Json");
  });

  Vitest.it("decodes, validates, and updates nested prop paths", () => {
    const Props = Schema.Struct({
      label: Schema.NonEmptyString,
      count: Schema.Int,
      note: Schema.optionalKey(Schema.String),
      nested: Schema.Struct({ flag: Schema.Boolean }),
    });

    const initial = { label: "Hello", count: 2, note: "hi", nested: { flag: false } };
    const omitted = Controls.setAtPath(initial, ["note"], undefined, { omitUndefined: true });
    const updated = Controls.setAtPath(omitted, ["nested", "flag"], true);

    Vitest.expect(Result.isSuccess(Controls.decodeProps(Props, updated))).toBe(true);
    Vitest.expect(Controls.getAtPath(updated, ["nested", "flag"])).toBe(true);
    Vitest.expect("note" in (updated as Record<string, unknown>)).toBe(false);

    const invalid = Controls.decodeProps(Props, {
      label: "",
      count: 1.5,
      nested: { flag: false },
    });

    Vitest.expect(Result.isFailure(invalid)).toBe(true);

    Vitest.expect(Result.isSuccess(Controls.parseJson('["a", "b"]'))).toBe(true);
    Vitest.expect(Result.isFailure(Controls.parseJson("{broken"))).toBe(true);
  });
});
