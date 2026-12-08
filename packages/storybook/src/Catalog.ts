import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as UiTesting from "effect/ui/testing";

export type AnyCase = UiTesting.Case.Case<UiTesting.Case.AnyComponent, unknown>;

export type ModuleLoader = () => Promise<unknown>;

export type Source =
  | AnyCase
  | ReadonlyArray<unknown>
  | Readonly<Record<string, unknown>>
  | Readonly<Record<string, ModuleLoader>>;

export class CatalogLoadError extends Schema.TaggedError<
  CatalogLoadError,
  { readonly brand: unique symbol }
>()("CatalogLoadError", {
  modulePath: Schema.String,
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

export const CaseEntryMetadata = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  componentName: Schema.String,
  folder: Schema.Array(Schema.String),
  modulePath: Schema.UndefinedOr(Schema.String),
});

export type CaseEntryMetadata = typeof CaseEntryMetadata.Type;

export interface CaseEntry extends CaseEntryMetadata {
  readonly case: AnyCase;
}

export const ErrorEntry = Schema.Struct({
  id: Schema.String,
  modulePath: Schema.String,
  folder: Schema.Array(Schema.String),
  message: Schema.String,
  prettyCause: Schema.String,
});

export type ErrorEntry = typeof ErrorEntry.Type;

export interface ComponentNode {
  readonly _tag: "Component";
  readonly id: string;
  readonly label: string;
  readonly cases: ReadonlyArray<CaseEntry>;
}

export interface ErrorNode {
  readonly _tag: "Error";
  readonly entry: ErrorEntry;
}

export interface FolderNode {
  readonly _tag: "Folder";
  readonly id: string;
  readonly label: string;
  readonly children: ReadonlyArray<TreeNode>;
}

export type TreeNode = FolderNode | ComponentNode | ErrorNode;

export interface Catalog {
  readonly entries: ReadonlyArray<CaseEntry>;
  readonly errors: ReadonlyArray<ErrorEntry>;
  readonly tree: ReadonlyArray<TreeNode>;
  readonly byId: ReadonlyMap<string, CaseEntry>;
  readonly errorsById: ReadonlyMap<string, ErrorEntry>;
}

const isCase = (value: unknown): value is AnyCase => UiTesting.Case.isCase(value);

const isModulePathKey = (key: string): boolean =>
  key.includes("/") || /\.(?:[cm]?[jt]sx?)$/.test(key);

const stripLeadingRoots = (segments: ReadonlyArray<string>): ReadonlyArray<string> => {
  if (segments.length === 0) return segments;

  const first = segments[0]?.toLowerCase();

  if (first === "src" || first === "stories" || first === "cases") {
    return segments.slice(1);
  }

  return segments;
};

export const folderFromModulePath = (modulePath: string | undefined): ReadonlyArray<string> => {
  if (modulePath === undefined || modulePath.length === 0) return [];

  const normalized = modulePath
    .replaceAll("\\", "/")
    .replace(/^\.+\//, "")
    .replace(/^\/+/, "");

  const segments = normalized.split("/").filter((part) => part.length > 0 && part !== ".");

  if (segments.length <= 1) return [];

  return stripLeadingRoots(segments.slice(0, -1));
};

const slugifySegment = (segment: string): string => {
  const cleaned = segment
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return cleaned.length > 0 ? cleaned : "case";
};

const deriveCaseParts = (
  entry: AnyCase,
  fallbackKey: string | undefined,
): { readonly componentName: string; readonly title: string } => {
  const rawComponentName = entry.component.definition.name;
  const componentName = rawComponentName.length > 0 ? rawComponentName : "Component";
  const prefix = `${componentName}/`;

  if (entry.name.startsWith(prefix)) {
    const suffix = entry.name.slice(prefix.length);

    return {
      componentName,
      title: suffix.length > 0 ? suffix : (fallbackKey ?? "default"),
    };
  }

  return {
    componentName,
    title: entry.name.length > 0 ? entry.name : (fallbackKey ?? "default"),
  };
};

const collectFromModuleValue = (
  value: unknown,
): ReadonlyArray<{ readonly key: string | undefined; readonly entry: AnyCase }> => {
  if (isCase(value)) {
    return [{ key: undefined, entry: value }];
  }

  const collected: Array<{ readonly key: string | undefined; readonly entry: AnyCase }> = [];

  if (Array.isArray(value)) {
    for (const item of value) {
      if (isCase(item)) {
        collected.push({ key: undefined, entry: item });
      } else if (Predicate.isObject(item)) {
        for (const [nestedKey, nestedValue] of Object.entries(item)) {
          if (isCase(nestedValue)) {
            collected.push({ key: nestedKey, entry: nestedValue });
          }
        }
      }
    }

    return collected;
  }

  if (Predicate.isObject(value)) {
    for (const [exportKey, exportValue] of Object.entries(value)) {
      if (isCase(exportValue)) {
        collected.push({ key: exportKey, entry: exportValue });
      } else if (Predicate.isObject(exportValue)) {
        for (const [nestedKey, nestedValue] of Object.entries(exportValue)) {
          if (isCase(nestedValue)) {
            collected.push({ key: nestedKey, entry: nestedValue });
          }
        }
      }
    }
  }

  return collected;
};

const isModuleMapRecord = (record: Readonly<Record<string, unknown>>): boolean => {
  const entries = Object.entries(record);

  if (entries.length === 0) return false;

  if (entries.some(([, value]) => Predicate.isFunction(value))) {
    return true;
  }

  return entries.every(
    ([key, value]) => isModulePathKey(key) && !isCase(value) && Predicate.isObject(value),
  );
};

interface MutableFolder {
  readonly id: string;
  readonly label: string;
  readonly folders: Map<string, MutableFolder>;
  readonly components: Map<string, Array<CaseEntry>>;
  readonly errors: Array<ErrorEntry>;
}

const makeMutableFolder = (id: string, label: string): MutableFolder => ({
  id,
  label,
  folders: new Map(),
  components: new Map(),
  errors: [],
});

const ensureFolder = (root: MutableFolder, path: ReadonlyArray<string>): MutableFolder => {
  let current = root;
  const prefix: Array<string> = [];

  for (const segment of path) {
    prefix.push(segment);

    const existing = current.folders.get(segment);

    if (existing !== undefined) {
      current = existing;
    } else {
      const next = makeMutableFolder(`folder:${prefix.join("/")}`, segment);

      current.folders.set(segment, next);
      current = next;
    }
  }

  return current;
};

const freezeFolderChildren = (folder: MutableFolder): ReadonlyArray<TreeNode> => {
  const folderNodes: Array<FolderNode> = Array.from(folder.folders.values())
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((child) => ({
      _tag: "Folder",
      id: child.id,
      label: child.label,
      children: freezeFolderChildren(child),
    }));

  const componentNodes: Array<ComponentNode> = Array.from(folder.components.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([componentName, cases]) => ({
      _tag: "Component",
      id:
        folder.id.length > 0
          ? `component:${folder.id}/${componentName}`
          : `component:${componentName}`,
      label: componentName,
      cases,
    }));

  const errorNodes: Array<ErrorNode> = folder.errors
    .slice()
    .sort((a, b) => a.modulePath.localeCompare(b.modulePath))
    .map((entry) => ({
      _tag: "Error",
      entry,
    }));

  return [...folderNodes, ...componentNodes, ...errorNodes];
};

const assembleCatalog = (
  rawCases: ReadonlyArray<{
    readonly modulePath: string | undefined;
    readonly key: string | undefined;
    readonly entry: AnyCase;
  }>,
  errors: ReadonlyArray<ErrorEntry>,
): Catalog => {
  const usedIds = new Map<string, number>();
  const entries: Array<CaseEntry> = [];
  const byId = new Map<string, CaseEntry>();
  const errorsById = new Map<string, ErrorEntry>();
  const root = makeMutableFolder("", "");

  for (const item of rawCases) {
    const folder = folderFromModulePath(item.modulePath);
    const { componentName, title } = deriveCaseParts(item.entry, item.key);
    const baseId = [...folder, componentName, title].map(slugifySegment).join("/");
    const seenCount = usedIds.get(baseId) ?? 0;

    usedIds.set(baseId, seenCount + 1);

    const id = seenCount === 0 ? baseId : `${baseId}#${seenCount + 1}`;

    const caseEntry: CaseEntry = {
      id,
      title,
      componentName,
      folder: [...folder],
      modulePath: item.modulePath,
      case: item.entry,
    };

    entries.push(caseEntry);
    byId.set(id, caseEntry);

    const targetFolder = ensureFolder(root, folder);
    const existingList = targetFolder.components.get(componentName);

    if (existingList !== undefined) {
      existingList.push(caseEntry);
    } else {
      targetFolder.components.set(componentName, [caseEntry]);
    }
  }

  for (const errorEntry of errors) {
    errorsById.set(errorEntry.id, errorEntry);

    const targetFolder = ensureFolder(root, errorEntry.folder);

    targetFolder.errors.push(errorEntry);
  }

  return {
    entries,
    errors,
    tree: freezeFolderChildren(root),
    byId,
    errorsById,
  };
};

export const fromEager = (source: Source): Catalog => {
  if (isCase(source) || Array.isArray(source)) {
    const collected = collectFromModuleValue(source).map((item) => ({
      modulePath: undefined,
      key: item.key,
      entry: item.entry,
    }));

    return assembleCatalog(collected, []);
  }

  if (Predicate.isObject(source) && isModuleMapRecord(source)) {
    const collected: Array<{
      readonly modulePath: string | undefined;
      readonly key: string | undefined;
      readonly entry: AnyCase;
    }> = [];

    for (const [modulePath, moduleValue] of Object.entries(source)) {
      if (Predicate.isFunction(moduleValue)) continue;

      for (const item of collectFromModuleValue(moduleValue)) {
        collected.push({
          modulePath,
          key: item.key,
          entry: item.entry,
        });
      }
    }

    return assembleCatalog(collected, []);
  }

  const collected = collectFromModuleValue(source).map((item) => ({
    modulePath: undefined,
    key: item.key,
    entry: item.entry,
  }));

  return assembleCatalog(collected, []);
};

const formatErrorMessage = (error: unknown): string => {
  if (Predicate.isError(error) && error.message.length > 0) {
    return error.message;
  }

  if (Predicate.isString(error) && error.length > 0) {
    return error;
  }

  return String(error);
};

export const load: (source: Source) => Effect.Effect<Catalog> = Effect.fnUntraced(function* (
  source: Source,
) {
  if (isCase(source) || Array.isArray(source)) {
    return fromEager(source);
  }

  if (!Predicate.isObject(source) || !isModuleMapRecord(source)) {
    return fromEager(source);
  }

  const moduleEntries = Object.entries(source);

  const loaded = yield* Effect.forEach(
    moduleEntries,
    ([modulePath, value]) => {
      if (!Predicate.isFunction(value)) {
        return Effect.succeed({
          _tag: "Loaded" as const,
          modulePath,
          items: collectFromModuleValue(value),
        });
      }

      const loader = value as ModuleLoader;

      return Effect.tryPromise({
        try: () => loader(),
        catch: (cause) =>
          CatalogLoadError.make({
            modulePath,
            message: formatErrorMessage(cause),
            cause,
          }),
      }).pipe(
        Effect.map((moduleExports) => ({
          _tag: "Loaded" as const,
          modulePath,
          items: collectFromModuleValue(moduleExports),
        })),
        Effect.catchCause((cause) =>
          Effect.succeed({
            _tag: "Failed" as const,
            error: {
              id: `error:${modulePath}`,
              modulePath,
              folder: [...folderFromModulePath(modulePath)],
              message: Cause.pretty(cause).split("\n")[0] ?? `Failed to load ${modulePath}`,
              prettyCause: Cause.pretty(cause),
            } satisfies ErrorEntry,
          }),
        ),
      );
    },
    { concurrency: 8 },
  );

  const collected: Array<{
    readonly modulePath: string | undefined;
    readonly key: string | undefined;
    readonly entry: AnyCase;
  }> = [];

  const errors: Array<ErrorEntry> = [];

  for (const outcome of loaded) {
    if (outcome._tag === "Failed") {
      errors.push(outcome.error);
    } else {
      for (const item of outcome.items) {
        collected.push({
          modulePath: outcome.modulePath,
          key: item.key,
          entry: item.entry,
        });
      }
    }
  }

  return assembleCatalog(collected, errors);
});

const matchesQuery = (text: string, normalizedQuery: string): boolean =>
  text.toLowerCase().includes(normalizedQuery);

export const filterTree = (
  nodes: ReadonlyArray<TreeNode>,
  query: string,
): ReadonlyArray<TreeNode> => {
  const normalized = query.trim().toLowerCase();

  if (normalized.length === 0) return nodes;

  const filtered: Array<TreeNode> = [];

  for (const node of nodes) {
    switch (node._tag) {
      case "Folder": {
        if (matchesQuery(node.label, normalized)) {
          filtered.push(node);
        } else {
          const children = filterTree(node.children, normalized);

          if (children.length > 0) {
            filtered.push({
              ...node,
              children,
            });
          }
        }

        break;
      }

      case "Component": {
        if (matchesQuery(node.label, normalized)) {
          filtered.push(node);
        } else {
          const cases = node.cases.filter(
            (entry) =>
              matchesQuery(entry.title, normalized) ||
              matchesQuery(entry.id, normalized) ||
              matchesQuery(entry.folder.join("/"), normalized),
          );

          if (cases.length > 0) {
            filtered.push({
              ...node,
              cases,
            });
          }
        }

        break;
      }

      case "Error": {
        if (
          matchesQuery(node.entry.modulePath, normalized) ||
          matchesQuery(node.entry.message, normalized)
        ) {
          filtered.push(node);
        }

        break;
      }
    }
  }

  return filtered;
};

export const collectFolderIds = (nodes: ReadonlyArray<TreeNode>): ReadonlyArray<string> => {
  const ids: Array<string> = [];

  for (const node of nodes) {
    if (node._tag === "Folder") {
      ids.push(node.id, ...collectFolderIds(node.children));
    } else if (node._tag === "Component") {
      ids.push(node.id);
    }
  }

  return ids;
};
