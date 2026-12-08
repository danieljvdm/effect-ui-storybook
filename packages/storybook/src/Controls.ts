import * as Predicate from "effect/Predicate";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as SchemaAST from "effect/SchemaAST";

export const Presence = Schema.Struct({
  optionalKey: Schema.Boolean,
  allowsUndefined: Schema.Boolean,
  allowsNull: Schema.Boolean,
});

export type Presence = typeof Presence.Type;

export const ControlOption = Schema.Struct({
  label: Schema.String,
  value: Schema.Union([Schema.String, Schema.Finite]),
});

export type ControlOption = typeof ControlOption.Type;

interface ControlBase {
  readonly name: string;
  readonly path: ReadonlyArray<string>;
  readonly label: string;
  readonly description: string | undefined;
  readonly presence: Presence;
}

export interface BooleanControl extends ControlBase {
  readonly _tag: "Boolean";
}

export interface StringControl extends ControlBase {
  readonly _tag: "String";
}

export interface NumberControl extends ControlBase {
  readonly _tag: "Number";
  readonly integer: boolean;
}

export interface SelectControl extends ControlBase {
  readonly _tag: "Select";
  readonly options: ReadonlyArray<ControlOption>;
}

export interface StructControl extends ControlBase {
  readonly _tag: "Struct";
  readonly fields: ReadonlyArray<ControlDescriptor>;
}

export interface JsonControl extends ControlBase {
  readonly _tag: "Json";
}

export type ControlDescriptor =
  | BooleanControl
  | StringControl
  | NumberControl
  | SelectControl
  | StructControl
  | JsonControl;

const defaultPresence: Presence = {
  optionalKey: false,
  allowsUndefined: false,
  allowsNull: false,
};

export const isOptionalOrNullable = (presence: Presence): boolean =>
  presence.optionalKey || presence.allowsUndefined || presence.allowsNull;

export const absentValue = (presence: Presence): null | undefined =>
  presence.allowsNull && !presence.optionalKey && !presence.allowsUndefined ? null : undefined;

const mergePresence = (a: Presence, b: Presence): Presence => ({
  optionalKey: a.optionalKey || b.optionalKey,
  allowsUndefined: a.allowsUndefined || b.allowsUndefined,
  allowsNull: a.allowsNull || b.allowsNull,
});

const hasIntegerCheck = (ast: SchemaAST.Number): boolean => {
  if (ast.checks === undefined) return false;

  for (const check of ast.checks) {
    const annotations = check.annotations;

    if (annotations !== undefined) {
      const id = annotations.id;
      const meta = annotations.meta;
      const representation = annotations.representation;
      const arbitraryConstraint = annotations.arbitraryConstraint;

      if (
        id === "isInt" ||
        (Predicate.isObject(meta) && meta._tag === "isInt") ||
        (Predicate.isObject(representation) && representation.id === "effect/schema/isInt") ||
        (Predicate.isObject(arbitraryConstraint) && arbitraryConstraint.number === "integer")
      ) {
        return true;
      }
    }
  }

  return false;
};

const flattenUnionMembers = (
  types: ReadonlyArray<SchemaAST.AST>,
  seen: ReadonlySet<SchemaAST.AST>,
): {
  readonly members: ReadonlyArray<SchemaAST.AST>;
  readonly allowsNull: boolean;
  readonly allowsUndefined: boolean;
  readonly hasCycleOrEncoding: boolean;
  readonly seen: ReadonlySet<SchemaAST.AST>;
} => {
  const members: Array<SchemaAST.AST> = [];
  let allowsNull = false;
  let allowsUndefined = false;
  let hasCycleOrEncoding = false;
  let currentSeen = seen;

  for (const raw of types) {
    let current: SchemaAST.AST = raw;

    while (current._tag === "Suspend") {
      if (currentSeen.has(current)) {
        hasCycleOrEncoding = true;

        break;
      }

      const nextSeen = new Set(currentSeen);

      nextSeen.add(current);
      currentSeen = nextSeen;
      current = current.thunk();
    }

    if (hasCycleOrEncoding) break;

    if (current._tag === "Null" && current.encoding === undefined) {
      allowsNull = true;
    } else if (current._tag === "Undefined" && current.encoding === undefined) {
      allowsUndefined = true;
    } else if (current._tag === "Union" && current.encoding === undefined) {
      const nested = flattenUnionMembers(current.types, currentSeen);

      allowsNull = allowsNull || nested.allowsNull;
      allowsUndefined = allowsUndefined || nested.allowsUndefined;
      hasCycleOrEncoding = hasCycleOrEncoding || nested.hasCycleOrEncoding;
      currentSeen = nested.seen;
      members.push(...nested.members);
    } else {
      members.push(current);
    }
  }

  return { members, allowsNull, allowsUndefined, hasCycleOrEncoding, seen: currentSeen };
};

const describeAst = (
  rawAst: SchemaAST.AST,
  name: string,
  path: ReadonlyArray<string>,
  seen: ReadonlySet<SchemaAST.AST>,
  inheritedPresence: Presence,
): ControlDescriptor => {
  const ownPresence: Presence = {
    optionalKey: SchemaAST.isOptional(rawAst),
    allowsUndefined: false,
    allowsNull: false,
  };

  const presence = mergePresence(inheritedPresence, ownPresence);
  const label = SchemaAST.resolveTitle(rawAst) ?? name;
  const description = SchemaAST.resolveDescription(rawAst);

  const makeJson = (finalPresence: Presence): JsonControl => ({
    _tag: "Json",
    name,
    path,
    label,
    description,
    presence: finalPresence,
  });

  if (rawAst.encoding !== undefined) {
    return makeJson(presence);
  }

  let ast: SchemaAST.AST = rawAst;
  let nextSeen = seen;

  while (ast._tag === "Suspend") {
    if (nextSeen.has(ast)) {
      return makeJson(presence);
    }

    const updated = new Set(nextSeen);

    updated.add(ast);
    nextSeen = updated;
    ast = ast.thunk();

    if (ast.encoding !== undefined) {
      return makeJson(presence);
    }
  }

  switch (ast._tag) {
    case "Boolean":
      return {
        _tag: "Boolean",
        name,
        path,
        label,
        description,
        presence,
      };

    case "String":
      return {
        _tag: "String",
        name,
        path,
        label,
        description,
        presence,
      };

    case "Number":
      return {
        _tag: "Number",
        name,
        path,
        label,
        description,
        presence,
        integer: hasIntegerCheck(ast),
      };

    case "Literal": {
      if (Predicate.isString(ast.literal) || Predicate.isNumber(ast.literal)) {
        return {
          _tag: "Select",
          name,
          path,
          label,
          description,
          presence,
          options: [{ label: String(ast.literal), value: ast.literal }],
        };
      }

      if (Predicate.isBoolean(ast.literal)) {
        return {
          _tag: "Boolean",
          name,
          path,
          label,
          description,
          presence,
        };
      }

      return makeJson(presence);
    }

    case "Enum": {
      const options: Array<ControlOption> = [];

      for (const [enumLabel, enumValue] of ast.enums) {
        if (!Predicate.isString(enumValue) && !Predicate.isNumber(enumValue)) {
          return makeJson(presence);
        }

        options.push({ label: enumLabel, value: enumValue });
      }

      if (options.length === 0) {
        return makeJson(presence);
      }

      return {
        _tag: "Select",
        name,
        path,
        label,
        description,
        presence,
        options,
      };
    }

    case "Union": {
      const flattened = flattenUnionMembers(ast.types, nextSeen);

      const unionPresence = mergePresence(presence, {
        optionalKey: false,
        allowsUndefined: flattened.allowsUndefined,
        allowsNull: flattened.allowsNull,
      });

      if (flattened.hasCycleOrEncoding || flattened.members.length === 0) {
        return makeJson(unionPresence);
      }

      if (flattened.members.length === 1) {
        const single = flattened.members[0];

        if (single === undefined) {
          return makeJson(unionPresence);
        }

        const inner = describeAst(single, name, path, flattened.seen, unionPresence);

        return {
          ...inner,
          label: SchemaAST.resolveTitle(rawAst) ?? inner.label,
          description: description ?? inner.description,
        };
      }

      const allPrimitiveLiterals = flattened.members.every(
        (member): member is SchemaAST.Literal =>
          member._tag === "Literal" &&
          member.encoding === undefined &&
          (Predicate.isString(member.literal) || Predicate.isNumber(member.literal)),
      );

      if (allPrimitiveLiterals) {
        const seenValues = new Set<string | number>();
        const options: Array<ControlOption> = [];

        for (const member of flattened.members) {
          if (
            member._tag === "Literal" &&
            (Predicate.isString(member.literal) || Predicate.isNumber(member.literal)) &&
            !seenValues.has(member.literal)
          ) {
            seenValues.add(member.literal);
            options.push({ label: String(member.literal), value: member.literal });
          }
        }

        return {
          _tag: "Select",
          name,
          path,
          label,
          description,
          presence: unionPresence,
          options,
        };
      }

      const allBooleanLiterals = flattened.members.every(
        (member): member is SchemaAST.Literal =>
          member._tag === "Literal" &&
          member.encoding === undefined &&
          Predicate.isBoolean(member.literal),
      );

      if (allBooleanLiterals) {
        return {
          _tag: "Boolean",
          name,
          path,
          label,
          description,
          presence: unionPresence,
        };
      }

      return makeJson(unionPresence);
    }

    case "Objects": {
      if (ast.indexSignatures.length > 0 || ast.propertySignatures.length === 0) {
        return makeJson(presence);
      }

      if (nextSeen.has(ast)) {
        return makeJson(presence);
      }

      const allStringKeys = ast.propertySignatures.every((ps) => Predicate.isString(ps.name));

      if (!allStringKeys) {
        return makeJson(presence);
      }

      const objectSeen = new Set(nextSeen);

      objectSeen.add(ast);

      const fields = ast.propertySignatures.map((ps) => {
        const propName = String(ps.name);

        return describeAst(ps.type, propName, [...path, propName], objectSeen, defaultPresence);
      });

      return {
        _tag: "Struct",
        name,
        path,
        label,
        description,
        presence,
        fields,
      };
    }

    case "Arrays":
    case "Declaration":
    case "Null":
    case "Undefined":
    case "Void":
    case "Never":
    case "Unknown":
    case "Any":
    case "BigInt":
    case "Symbol":
    case "UniqueSymbol":
    case "ObjectKeyword":
    case "TemplateLiteral":
      return makeJson(presence);
  }
};

export const describeProps = (schema: Schema.Top): ReadonlyArray<ControlDescriptor> => {
  let ast: SchemaAST.AST = schema.ast;
  const seen = new Set<SchemaAST.AST>();

  while (ast._tag === "Suspend") {
    if (seen.has(ast)) {
      return [describeAst(ast, "props", [], seen, defaultPresence)];
    }

    seen.add(ast);
    ast = ast.thunk();
  }

  if (ast._tag === "Void" || ast._tag === "Undefined" || ast._tag === "Never") {
    return [];
  }

  if (ast._tag === "Objects" && ast.encoding === undefined && ast.indexSignatures.length === 0) {
    if (ast.propertySignatures.length === 0) {
      return [];
    }

    const stringProperties = ast.propertySignatures.filter((ps) => Predicate.isString(ps.name));

    if (stringProperties.length === ast.propertySignatures.length) {
      seen.add(ast);

      return stringProperties.map((ps) => {
        const propName = String(ps.name);

        return describeAst(ps.type, propName, [propName], seen, defaultPresence);
      });
    }
  }

  return [describeAst(ast, "props", [], seen, defaultPresence)];
};

export const defaultValueFor = (descriptor: ControlDescriptor): unknown => {
  switch (descriptor._tag) {
    case "Boolean":
      return false;

    case "String":
      return "";

    case "Number":
      return 0;

    case "Select":
      return descriptor.options[0]?.value ?? "";

    case "Struct": {
      const result: Record<string, unknown> = {};

      for (const field of descriptor.fields) {
        if (field.presence.optionalKey) continue;

        if (field.presence.allowsUndefined) {
          result[field.name] = undefined;
        } else if (field.presence.allowsNull) {
          result[field.name] = null;
        } else {
          result[field.name] = defaultValueFor(field);
        }
      }

      return result;
    }

    case "Json":
      return null;
  }
};

export const getAtPath = (root: unknown, path: ReadonlyArray<string>): unknown => {
  let current: unknown = root;

  for (const segment of path) {
    if (!Predicate.isObject(current)) return undefined;

    current = current[segment];
  }

  return current;
};

export const setAtPath = (
  root: unknown,
  path: ReadonlyArray<string>,
  value: unknown,
  options?: { readonly omitUndefined?: boolean | undefined },
): unknown => {
  if (path.length === 0) {
    return value;
  }

  const [head, ...tail] = path;

  if (head === undefined) {
    return value;
  }

  const base: Record<string, unknown> = Predicate.isObject(root) ? { ...root } : {};

  if (tail.length === 0) {
    if (value === undefined && options?.omitUndefined === true) {
      delete base[head];
    } else {
      base[head] = value;
    }

    return base;
  }

  base[head] = setAtPath(base[head], tail, value, options);

  return base;
};

export const decodeProps = (
  schema: Schema.Top,
  candidate: unknown,
): Result.Result<unknown, string> => {
  const decoder = Schema.decodeUnknownResult(schema as Schema.Codec<unknown, unknown>);

  return Result.mapError(decoder(candidate), (error) => error.message);
};

const JsonUnknown = Schema.fromJsonString(Schema.Unknown);
const decodeJsonUnknown = Schema.decodeUnknownResult(JsonUnknown);

export const parseJson = (raw: string): Result.Result<unknown, string> =>
  Result.mapError(decodeJsonUnknown(raw), (error) => error.message);

const toSerializable = (value: unknown, ancestors: ReadonlySet<unknown>): unknown => {
  if (value === null || value === undefined) return value;

  if (Predicate.isBoolean(value) || Predicate.isString(value)) return value;

  if (Predicate.isNumber(value)) {
    return Number.isFinite(value) ? value : String(value);
  }

  if (typeof value === "bigint") {
    return `${value.toString()}n`;
  }

  if (Predicate.isFunction(value)) {
    return `[Function ${value.name || "anonymous"}]`;
  }

  if (typeof value === "symbol") {
    return value.toString();
  }

  if (ancestors.has(value)) {
    return "[Circular]";
  }

  const nextAncestors = new Set(ancestors);

  nextAncestors.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => toSerializable(item, nextAncestors));
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Map) {
    return Object.fromEntries(
      Array.from(value.entries()).map(([k, v]) => [String(k), toSerializable(v, nextAncestors)]),
    );
  }

  if (value instanceof Set) {
    return Array.from(value.values()).map((item) => toSerializable(item, nextAncestors));
  }

  if (Predicate.isObject(value)) {
    const out: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) {
        out[key] = toSerializable(item, nextAncestors);
      }
    }

    return out;
  }

  return typeof value;
};

export const formatJson = (value: unknown): string => {
  if (value === undefined) return "undefined";

  const serialized = toSerializable(value, new Set());
  const text = JSON.stringify(serialized, null, 2);

  return text ?? "undefined";
};

export const pathKey = (path: ReadonlyArray<string>): string =>
  path.length === 0 ? "$root" : path.join(".");
