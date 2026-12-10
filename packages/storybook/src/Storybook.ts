import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Ui from "effect/ui";
import * as UiHtml from "effect/ui/html";
import * as UiKit from "effect/ui/kit";

import * as Catalog from "./Catalog.ts";
import * as Controls from "./Controls.ts";
import * as Icons from "./internal/Icons.ts";
import * as Stage from "./Stage.ts";

export const Viewport = Schema.Literals(["responsive", "375", "768", "1280"]);

export type Viewport = typeof Viewport.Type;

export const InspectorTab = Schema.Literals(["controls", "activity"]);

export type InspectorTab = typeof InspectorTab.Type;

export const UrlState = Schema.Struct({
  caseId: Schema.NullOr(Schema.String),
  viewport: Viewport,
  theme: Stage.StageTheme,
  isolated: Schema.Boolean,
});

export type UrlState = typeof UrlState.Type;

export const parseUrlState = (search: string): UrlState => {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const rawCase = params.get("case");
  const rawViewport = params.get("viewport")?.replace(/px$/i, "") ?? "";
  const rawTheme = params.get("theme") ?? "";
  const rawIsolated = params.get("isolated");

  const viewport: Viewport =
    rawViewport === "375" || rawViewport === "768" || rawViewport === "1280"
      ? rawViewport
      : "responsive";

  const theme: Stage.StageTheme =
    rawTheme === "light" || rawTheme === "dark" || rawTheme === "grid" || rawTheme === "system"
      ? rawTheme
      : "system";

  return {
    caseId: rawCase !== null && rawCase.length > 0 ? rawCase : null,
    viewport,
    theme,
    isolated: rawIsolated === "1" || rawIsolated === "true",
  };
};

export const formatUrlSearch = (state: UrlState): string => {
  const params = new URLSearchParams();

  if (state.caseId !== null && state.caseId.length > 0) {
    params.set("case", state.caseId);
  }

  if (state.viewport !== "responsive") {
    params.set("viewport", state.viewport);
  }

  if (state.theme !== "system") {
    params.set("theme", state.theme);
  }

  if (state.isolated) {
    params.set("isolated", "1");
  }

  const encoded = params.toString();

  return encoded.length > 0 ? `?${encoded}` : "";
};

const SyncUrlCommand = Ui.Command.make(
  "Storybook.syncUrl",
  { args: { search: Schema.String } },
  ({ search }) =>
    Effect.sync(() => {
      const win = globalThis.window;

      if (
        win !== undefined &&
        win.location !== undefined &&
        win.history !== undefined &&
        typeof win.history.replaceState === "function"
      ) {
        const nextUrl = `${win.location.pathname}${search}${win.location.hash}`;
        const currentUrl = `${win.location.pathname}${win.location.search}${win.location.hash}`;

        if (nextUrl !== currentUrl) {
          win.history.replaceState(null, "", nextUrl);
        }
      }

      return Ui.Component.noop;
    }),
);

const searchInputRef = Ui.Renderer.ref<HTMLInputElement>("storybook-search-input");

const AbsentKind = Schema.Literals(["omit", "undefined", "null"]);

type AbsentKind = typeof AbsentKind.Type;

export const WorkbenchMessage = Ui.UiSchema.TaggedEnum({
  SelectedEntry: { id: Schema.String },
  ChangedSearch: { value: Schema.String },
  ClearedSearch: {},
  FocusedSearch: {},
  ToggledSidebar: {},
  ToggledCollapse: { id: Schema.String },
  ClickedRemount: {},
  ChangedViewport: { viewport: Viewport },
  ChangedTheme: { theme: Stage.StageTheme },
  ToggledIsolated: {},
  SelectedInspectorTab: { tab: InspectorTab },
  StageReported: { event: Stage.StageEvent },
  ChangedBooleanControl: {
    path: Schema.Array(Schema.String),
    value: Schema.Boolean,
  },
  ChangedStringControl: {
    path: Schema.Array(Schema.String),
    value: Schema.String,
  },
  ChangedNumberControl: {
    path: Schema.Array(Schema.String),
    raw: Schema.String,
  },
  ChangedSelectControl: {
    path: Schema.Array(Schema.String),
    raw: Schema.String,
    isNumber: Schema.Boolean,
  },
  ChangedJsonControl: {
    path: Schema.Array(Schema.String),
    raw: Schema.String,
  },
  ToggledPresence: {
    path: Schema.Array(Schema.String),
    present: Schema.Boolean,
    absentKind: AbsentKind,
    defaultValue: Schema.Any,
  },
  ClickedResetControls: {},
  ClickedClearActivity: {},
});

export type WorkbenchMessage = typeof WorkbenchMessage.Type;

const StageConfigSchema = Schema.declare((value): value is Stage.StageRuntimeConfig =>
  Predicate.isObject(value),
);

export const WorkbenchProps = Schema.Struct({
  catalog: Schema.Any,
  title: Schema.String,
  styles: Schema.Array(Schema.String),
  stylesheets: Schema.Array(Schema.String),
  stageConfig: StageConfigSchema,
  initialCaseId: Schema.NullOr(Schema.String),
  initialViewport: Viewport,
  initialTheme: Stage.StageTheme,
  initialIsolated: Schema.Boolean,
  syncUrl: Schema.Boolean,
});

export type WorkbenchProps = typeof WorkbenchProps.Type;

const StageFailure = Schema.Struct({
  location: Schema.String,
  prettyCause: Schema.String,
});

export const WorkbenchModel = Schema.Struct({
  selectedId: Schema.NullOr(Schema.String),
  search: Schema.String,
  sidebarOpen: Schema.Boolean,
  collapsedIds: Schema.Array(Schema.String),
  viewport: Viewport,
  theme: Stage.StageTheme,
  isolated: Schema.Boolean,
  inspectorTab: InspectorTab,
  remountSeq: Schema.Finite,
  propsSeq: Schema.Finite,
  initialProps: Schema.Any,
  draftProps: Schema.Any,
  stageProps: Schema.Any,
  jsonDrafts: Schema.Record(Schema.String, Schema.String),
  numberDrafts: Schema.Record(Schema.String, Schema.String),
  controlErrors: Schema.Record(Schema.String, Schema.String),
  lastPresentValues: Schema.Record(Schema.String, Schema.Any),
  activity: Schema.Array(Stage.ActivityItem),
  modelSnapshot: Schema.Any,
  hasModelSnapshot: Schema.Boolean,
  stageFailure: Schema.NullOr(StageFailure),
});

export type WorkbenchModel = typeof WorkbenchModel.Type;

const MAX_ACTIVITY_ITEMS = 200;

const asCatalog = (value: unknown): Catalog.Catalog => value as Catalog.Catalog;

const resolveInitialSelection = (
  catalog: Catalog.Catalog,
  requestedId: string | null,
): string | null => {
  if (requestedId !== null) {
    if (catalog.byId.has(requestedId) || catalog.errorsById.has(requestedId)) {
      return requestedId;
    }
  }

  const firstCase = catalog.entries[0];

  if (firstCase !== undefined) return firstCase.id;

  const firstError = catalog.errors[0];

  if (firstError !== undefined) return firstError.id;

  return null;
};

const syncUrlFor = (
  props: WorkbenchProps,
  model: {
    readonly selectedId: string | null;
    readonly viewport: Viewport;
    readonly theme: Stage.StageTheme;
    readonly isolated: boolean;
  },
) =>
  props.syncUrl
    ? [
        SyncUrlCommand.make({
          search: formatUrlSearch({
            caseId: model.selectedId,
            viewport: model.viewport,
            theme: model.theme,
            isolated: model.isolated,
          }),
        }),
      ]
    : [];

const seedPropsForCase = (entry: Catalog.CaseEntry | undefined): unknown => {
  if (entry === undefined) return {};

  return Effect.isEffect(entry.case.props) ? {} : entry.case.props;
};

const buildJsonDrafts = (
  descriptors: ReadonlyArray<Controls.ControlDescriptor>,
  propsValue: unknown,
): Record<string, string> => {
  const out: Record<string, string> = {};

  const visit = (list: ReadonlyArray<Controls.ControlDescriptor>): void => {
    for (const descriptor of list) {
      if (descriptor._tag === "Json") {
        const value = Controls.getAtPath(propsValue, descriptor.path);

        out[Controls.pathKey(descriptor.path)] =
          value === undefined ? "" : Controls.formatJson(value);
      } else if (descriptor._tag === "Struct") {
        visit(descriptor.fields);
      }
    }
  };

  visit(descriptors);

  return out;
};

const withoutKey = <T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> => {
  const next: Record<string, T> = {};

  for (const [k, v] of Object.entries(record)) {
    if (k !== key) {
      next[k] = v;
    }
  }

  return next;
};

const applyValidatedProps = (
  model: WorkbenchModel,
  catalog: Catalog.Catalog,
  candidateProps: unknown,
  overrides?: {
    readonly jsonDrafts?: Record<string, string>;
    readonly numberDrafts?: Record<string, string>;
    readonly controlErrors?: Record<string, string>;
    readonly lastPresentValues?: Record<string, unknown>;
  },
): WorkbenchModel => {
  const activeEntry = model.selectedId !== null ? catalog.byId.get(model.selectedId) : undefined;
  const baseErrors = withoutKey(overrides?.controlErrors ?? model.controlErrors, "$root");

  if (activeEntry === undefined) {
    return {
      ...model,
      draftProps: candidateProps,
      jsonDrafts: overrides?.jsonDrafts ?? model.jsonDrafts,
      numberDrafts: overrides?.numberDrafts ?? model.numberDrafts,
      controlErrors: baseErrors,
      lastPresentValues: overrides?.lastPresentValues ?? model.lastPresentValues,
    };
  }

  const decoded = Controls.decodeProps(activeEntry.case.component.definition.props, candidateProps);

  if (Result.isFailure(decoded)) {
    return {
      ...model,
      draftProps: candidateProps,
      jsonDrafts: overrides?.jsonDrafts ?? model.jsonDrafts,
      numberDrafts: overrides?.numberDrafts ?? model.numberDrafts,
      controlErrors: {
        ...baseErrors,
        $root: decoded.failure,
      },
      lastPresentValues: overrides?.lastPresentValues ?? model.lastPresentValues,
    };
  }

  return {
    ...model,
    draftProps: decoded.success,
    stageProps: decoded.success,
    propsSeq: model.propsSeq + 1,
    jsonDrafts: overrides?.jsonDrafts ?? model.jsonDrafts,
    numberDrafts: overrides?.numberDrafts ?? model.numberDrafts,
    controlErrors: baseErrors,
    lastPresentValues: overrides?.lastPresentValues ?? model.lastPresentValues,
  };
};

const resetStateForSelection = (
  model: WorkbenchModel,
  catalog: Catalog.Catalog,
  selectedId: string | null,
  remountSeq: number,
): WorkbenchModel => {
  const activeEntry = selectedId !== null ? catalog.byId.get(selectedId) : undefined;
  const seeded = seedPropsForCase(activeEntry);

  const descriptors =
    activeEntry !== undefined
      ? Controls.describeProps(activeEntry.case.component.definition.props)
      : [];

  return {
    ...model,
    selectedId,
    remountSeq,
    propsSeq: 0,
    initialProps: seeded,
    draftProps: seeded,
    stageProps: seeded,
    jsonDrafts: buildJsonDrafts(descriptors, seeded),
    numberDrafts: {},
    controlErrors: {},
    lastPresentValues: {},
    activity: [],
    modelSnapshot: undefined,
    hasModelSnapshot: false,
    stageFailure: null,
  };
};

const viewportWidthPx = (viewport: Viewport): string => {
  switch (viewport) {
    case "responsive":
      return "100%";

    case "375":
      return "375px";

    case "768":
      return "768px";

    case "1280":
      return "1280px";
  }
};

const viewportLabel = (viewport: Viewport): string => {
  switch (viewport) {
    case "responsive":
      return "Responsive";

    case "375":
      return "375px";

    case "768":
      return "768px";

    case "1280":
      return "1280px";
  }
};

const themeLabel = (theme: Stage.StageTheme): string => {
  switch (theme) {
    case "system":
      return "System";

    case "light":
      return "Light";

    case "dark":
      return "Dark";

    case "grid":
      return "Grid";
  }
};

const chromeThemeAttr = (theme: Stage.StageTheme): "system" | "light" | "dark" => {
  if (theme === "dark") return "dark";

  if (theme === "light" || theme === "grid") return "light";

  return "system";
};

const absentKindFor = (presence: Controls.Presence): AbsentKind => {
  if (presence.optionalKey) return "omit";

  if (presence.allowsUndefined) return "undefined";

  return "null";
};

const absentLabelFor = (presence: Controls.Presence): string =>
  presence.allowsNull && !presence.optionalKey && !presence.allowsUndefined ? "null" : "undefined";

type HtmlHelper = Ui.View.Helper<WorkbenchMessage, WorkbenchProps> &
  Ui.View.Tags<UiHtml.Html.Elements, WorkbenchMessage>;

const kindLabel = (descriptor: Controls.ControlDescriptor): string => {
  switch (descriptor._tag) {
    case "Boolean":
      return "boolean";

    case "String":
      return "string";

    case "Number":
      return descriptor.integer ? "int" : "number";

    case "Select":
      return "enum";

    case "Struct":
      return "struct";

    case "Json":
      return "json";
  }
};

const activityTag = (kind: Stage.ActivityKind): string => {
  switch (kind) {
    case "event":
      return "EVENT";

    case "update":
      return "UPDATE";

    case "command-started":
    case "command-ended":
    case "command-interrupted":
      return "CMD";

    case "failed":
    case "layer-failed":
      return "FAIL";

    case "props-changed":
      return "PROPS";
  }
};

const TREE_INSET = 12;
const TREE_STEP = 12;
const TREE_CHEVRON = 12;
const TREE_GAP = 6;

const renderTreeNodes = (
  h: HtmlHelper,
  nodes: ReadonlyArray<Catalog.TreeNode>,
  model: WorkbenchModel,
  depth: number,
): ReadonlyArray<Ui.View.Content<WorkbenchMessage>> => {
  const searchActive = model.search.trim().length > 0;
  const collapsed = new Set(model.collapsedIds);
  const inset = TREE_INSET + depth * TREE_STEP;

  return nodes.map((node) => {
    switch (node._tag) {
      case "Folder": {
        const isOpen = searchActive || !collapsed.has(node.id);

        return h.div
          .key(node.id)
          .class("sb-tree-group sb-tree-folder")
          .children(
            h.button
              .attr("type", "button")
              .class("sb-tree-toggle sb-folder-toggle")
              .attr("aria-expanded", isOpen ? "true" : "false")
              .style({ paddingLeft: `${inset}px` })
              .on("click", WorkbenchMessage.ToggledCollapse({ id: node.id }))
              .children(
                Icons.chevronRight(h, "sb-chevron"),
                h.span.class("sb-folder-label").children(node.label),
              ),
            isOpen &&
              h.div
                .class("sb-tree-children")
                .children(...renderTreeNodes(h, node.children, model, depth + 1)),
          );
      }

      case "Component": {
        const isOpen = searchActive || !collapsed.has(node.id);

        return h.div
          .key(node.id)
          .class("sb-tree-group")
          .children(
            h.button
              .attr("type", "button")
              .class("sb-tree-toggle sb-component-toggle")
              .attr("aria-expanded", isOpen ? "true" : "false")
              .style({ paddingLeft: `${inset}px` })
              .on("click", WorkbenchMessage.ToggledCollapse({ id: node.id }))
              .children(
                Icons.chevronRight(h, "sb-chevron"),
                h.span.class("sb-component-label").children(node.label),
                h.span.class("sb-count").children(String(node.cases.length)),
              ),
            isOpen &&
              h.div.class("sb-tree-children").children(
                ...node.cases.map((entry) => {
                  const selected = model.selectedId === entry.id;

                  return h.button
                    .key(entry.id)
                    .attr("type", "button")
                    .class(selected ? "sb-case-item sb-case-item-active" : "sb-case-item")
                    .attr("aria-current", selected ? "page" : undefined)
                    .attr("data-case-id", entry.id)
                    .style({ paddingLeft: `${inset + TREE_CHEVRON + TREE_GAP}px` })
                    .on("click", WorkbenchMessage.SelectedEntry({ id: entry.id }))
                    .children(h.span.class("sb-case-title").children(entry.title));
                }),
              ),
          );
      }

      case "Error": {
        const selected = model.selectedId === node.entry.id;

        return h.button
          .key(node.entry.id)
          .attr("type", "button")
          .class(selected ? "sb-error-item sb-case-item-active" : "sb-error-item")
          .attr("aria-current", selected ? "page" : undefined)
          .style({ paddingLeft: `${inset}px` })
          .on("click", WorkbenchMessage.SelectedEntry({ id: node.entry.id }))
          .children(
            Icons.alert(h, "sb-error-icon"),
            h.span.class("sb-error-path").children(node.entry.modulePath),
          );
      }
    }
  });
};

const renderSwitch = (
  h: HtmlHelper,
  options: {
    readonly checked: boolean;
    readonly label: string;
    readonly small: boolean;
    readonly caption: string;
    readonly rowClass: string;
    readonly onToggle: (checked: boolean) => WorkbenchMessage;
  },
): Ui.View.Content<WorkbenchMessage> =>
  UiKit.Switch(h, {
    props: { checked: options.checked },
    onToggle: ({ checked }) => options.onToggle(checked),
    view: (parts) =>
      h.label.class(options.rowClass).children(
        parts
          .root(
            h.button
              .attr("type", "button")
              .class(options.small ? "sb-switch sb-switch-sm" : "sb-switch")
              .attr("aria-label", options.label),
          )
          .children(parts.thumb(h.span.class("sb-switch-thumb"))),
        h.span.class("sb-switch-value").children(options.caption),
      ),
  });

const renderControlHead = (
  h: HtmlHelper,
  descriptor: Controls.ControlDescriptor,
  presenceToggle: Ui.View.Content<WorkbenchMessage> | false,
): Ui.View.Content<WorkbenchMessage> =>
  h.div
    .class("sb-control-head")
    .children(
      h.span.class("sb-control-label").children(descriptor.label),
      h.span.class("sb-control-kind").children(kindLabel(descriptor)),
      presenceToggle,
    );

const renderControlField = (
  h: HtmlHelper,
  descriptor: Controls.ControlDescriptor,
  model: WorkbenchModel,
): Ui.View.Content<WorkbenchMessage> => {
  const key = Controls.pathKey(descriptor.path);
  const currentValue = Controls.getAtPath(model.draftProps, descriptor.path);
  const canBeAbsent = Controls.isOptionalOrNullable(descriptor.presence);
  const isAbsent = currentValue === undefined || currentValue === null;
  const fieldError = model.controlErrors[key];
  const invalid = fieldError !== undefined ? "true" : undefined;

  const presenceToggle =
    canBeAbsent &&
    renderSwitch(h, {
      checked: !isAbsent,
      label: `Toggle ${descriptor.label}`,
      small: true,
      caption: isAbsent ? absentLabelFor(descriptor.presence) : "set",
      rowClass: "sb-presence-toggle",
      onToggle: (checked) =>
        WorkbenchMessage.ToggledPresence({
          path: [...descriptor.path],
          present: checked,
          absentKind: absentKindFor(descriptor.presence),
          defaultValue: Controls.defaultValueFor(descriptor),
        }),
    });

  if (descriptor._tag === "Struct") {
    return h.div
      .key(key)
      .class("sb-control-row sb-control-struct")
      .attr("role", "group")
      .attr("aria-label", descriptor.label)
      .children(
        renderControlHead(h, descriptor, presenceToggle),
        descriptor.description !== undefined &&
          h.p.class("sb-control-desc").children(descriptor.description),
        !isAbsent
          ? h.div
              .class("sb-control-struct-fields")
              .children(...descriptor.fields.map((field) => renderControlField(h, field, model)))
          : h.div
              .class("sb-control-absent")
              .children(`Unset (${absentLabelFor(descriptor.presence)})`),
      );
  }

  let inputNode: Ui.View.Content<WorkbenchMessage>;

  if (isAbsent && canBeAbsent) {
    inputNode = h.div
      .class("sb-control-absent")
      .children(`Value is ${currentValue === null ? "null" : "undefined"}`);
  } else {
    switch (descriptor._tag) {
      case "Boolean": {
        const checked = currentValue === true;

        inputNode = renderSwitch(h, {
          checked,
          label: descriptor.label,
          small: false,
          caption: checked ? "true" : "false",
          rowClass: "sb-switch-row",
          onToggle: (nextChecked) =>
            WorkbenchMessage.ChangedBooleanControl({
              path: [...descriptor.path],
              value: nextChecked,
            }),
        });
        break;
      }

      case "String": {
        const strValue = Predicate.isString(currentValue) ? currentValue : "";

        inputNode = h.input
          .attr("type", "text")
          .attr("aria-label", descriptor.label)
          .attr("aria-invalid", invalid)
          .attr("spellcheck", "false")
          .class("sb-input")
          .value(strValue)
          .on("input", ({ value }) =>
            WorkbenchMessage.ChangedStringControl({
              path: [...descriptor.path],
              value,
            }),
          );
        break;
      }

      case "Number": {
        const rawDraft = model.numberDrafts[key];

        const numText =
          rawDraft !== undefined
            ? rawDraft
            : Predicate.isNumber(currentValue)
              ? String(currentValue)
              : "";

        inputNode = h.input
          .attr("type", "number")
          .attr("step", descriptor.integer ? "1" : "any")
          .attr("aria-label", descriptor.label)
          .attr("aria-invalid", invalid)
          .class("sb-input sb-input-number")
          .value(numText)
          .on("input", ({ value }) =>
            WorkbenchMessage.ChangedNumberControl({
              path: [...descriptor.path],
              raw: value,
            }),
          );
        break;
      }

      case "Select": {
        const currentStr =
          Predicate.isString(currentValue) || Predicate.isNumber(currentValue)
            ? String(currentValue)
            : String(descriptor.options[0]?.value ?? "");

        const firstIsNumber = Predicate.isNumber(descriptor.options[0]?.value);

        inputNode = h.span.class("sb-select-wrap").children(
          h.select
            .attr("aria-label", descriptor.label)
            .attr("aria-invalid", invalid)
            .class("sb-select")
            .value(currentStr)
            .on("change", ({ value }) =>
              WorkbenchMessage.ChangedSelectControl({
                path: [...descriptor.path],
                raw: value,
                isNumber: firstIsNumber,
              }),
            )
            .children(
              ...descriptor.options.map((opt) =>
                h.option
                  .key(String(opt.value))
                  .attr("value", String(opt.value))
                  .children(opt.label),
              ),
            ),
          Icons.chevronDown(h, "sb-select-caret"),
        );
        break;
      }

      case "Json": {
        const rawText =
          model.jsonDrafts[key] ??
          (currentValue === undefined ? "" : Controls.formatJson(currentValue));

        inputNode = h.textarea
          .attr("aria-label", descriptor.label)
          .attr("aria-invalid", invalid)
          .attr("rows", "4")
          .attr("spellcheck", "false")
          .class("sb-textarea")
          .value(rawText)
          .on("input", ({ value }) =>
            WorkbenchMessage.ChangedJsonControl({
              path: [...descriptor.path],
              raw: value,
            }),
          );
        break;
      }
    }
  }

  return h.div
    .key(key)
    .class("sb-control-row")
    .children(
      renderControlHead(h, descriptor, presenceToggle),
      descriptor.description !== undefined &&
        h.p.class("sb-control-desc").children(descriptor.description),
      inputNode,
      fieldError !== undefined &&
        h.p
          .class("sb-control-error")
          .attr("role", "alert")
          .children(Icons.alert(h, "sb-control-error-icon"), h.span.children(fieldError)),
    );
};

export const Workbench = UiHtml.Html.component({
  name: "StorybookWorkbench",
  props: WorkbenchProps,
  model: WorkbenchModel,
  message: WorkbenchMessage,
}).make({
  init: ($) => {
    const catalog = asCatalog($.props.catalog);
    const selectedId = resolveInitialSelection(catalog, $.props.initialCaseId);
    const activeEntry = selectedId !== null ? catalog.byId.get(selectedId) : undefined;
    const seeded = seedPropsForCase(activeEntry);

    const descriptors =
      activeEntry !== undefined
        ? Controls.describeProps(activeEntry.case.component.definition.props)
        : [];

    return {
      selectedId,
      search: "",
      sidebarOpen: true,
      collapsedIds: [],
      viewport: $.props.initialViewport,
      theme: $.props.initialTheme,
      isolated: $.props.initialIsolated,
      inspectorTab: "controls",
      remountSeq: 0,
      propsSeq: 0,
      initialProps: seeded,
      draftProps: seeded,
      stageProps: seeded,
      jsonDrafts: buildJsonDrafts(descriptors, seeded),
      numberDrafts: {},
      controlErrors: {},
      lastPresentValues: {},
      activity: [],
      modelSnapshot: undefined,
      hasModelSnapshot: false,
      stageFailure: null,
    };
  },
  subscriptions: () => [
    UiHtml.HtmlSubscription.shortcuts([{ key: "/", message: WorkbenchMessage.FocusedSearch() }]),
  ],
  update: {
    SelectedEntry: ($, { id }) => {
      if (id === $.model.selectedId) return $.model;

      const catalog = asCatalog($.props.catalog);
      const next = resetStateForSelection($.model, catalog, id, $.model.remountSeq);
      const cmds = syncUrlFor($.props, next);

      return cmds.length > 0 ? $.evolve(next).run(...cmds) : next;
    },

    ChangedSearch: ($, { value }) => $.evolve({ search: value }),

    ClearedSearch: ($) => $.evolve({ search: "" }),

    FocusedSearch: ($) =>
      $.evolve({ sidebarOpen: true, isolated: false }).run(
        UiHtml.HtmlCommand.focus(searchInputRef, () => Ui.Component.noop),
      ),

    ToggledSidebar: ($) => $.evolve({ sidebarOpen: !$.model.sidebarOpen }),

    ToggledCollapse: ($, { id }) => {
      const exists = $.model.collapsedIds.includes(id);

      const collapsedIds = exists
        ? $.model.collapsedIds.filter((item) => item !== id)
        : [...$.model.collapsedIds, id];

      return $.evolve({ collapsedIds });
    },

    ClickedRemount: ($) => {
      const catalog = asCatalog($.props.catalog);

      return resetStateForSelection($.model, catalog, $.model.selectedId, $.model.remountSeq + 1);
    },

    ChangedViewport: ($, { viewport }) => {
      const next = { ...$.model, viewport };
      const cmds = syncUrlFor($.props, next);

      return cmds.length > 0 ? $.evolve({ viewport }).run(...cmds) : next;
    },

    ChangedTheme: ($, { theme }) => {
      const next = { ...$.model, theme };
      const cmds = syncUrlFor($.props, next);

      return cmds.length > 0 ? $.evolve({ theme }).run(...cmds) : next;
    },

    ToggledIsolated: ($) => {
      const isolated = !$.model.isolated;
      const next = { ...$.model, isolated };
      const cmds = syncUrlFor($.props, next);

      return cmds.length > 0 ? $.evolve({ isolated }).run(...cmds) : next;
    },

    SelectedInspectorTab: ($, { tab }) => $.evolve({ inspectorTab: tab }),

    StageReported: ($, { event }) =>
      Stage.StageEvent.match(event, {
        Mounted: ({ props, model: mountedModel }) => {
          const catalog = asCatalog($.props.catalog);

          const activeEntry =
            $.model.selectedId !== null ? catalog.byId.get($.model.selectedId) : undefined;

          const descriptors =
            activeEntry !== undefined
              ? Controls.describeProps(activeEntry.case.component.definition.props)
              : [];

          return $.evolve({
            initialProps: props,
            draftProps: props,
            stageProps: props,
            jsonDrafts: buildJsonDrafts(descriptors, props),
            numberDrafts: {},
            controlErrors: {},
            modelSnapshot: mountedModel,
            hasModelSnapshot: true,
            stageFailure: null,
          });
        },

        Activity: ({ item }) => {
          const nextActivity = [item, ...$.model.activity].slice(0, MAX_ACTIVITY_ITEMS);

          return $.evolve({ activity: nextActivity });
        },

        ModelSnapshot: ({ model: snapshot }) =>
          $.evolve({
            modelSnapshot: snapshot,
            hasModelSnapshot: true,
          }),

        Failed: ({ location, prettyCause }) =>
          $.evolve({
            stageFailure: { location, prettyCause },
          }),
      }),

    ChangedBooleanControl: ($, { path, value }) => {
      const catalog = asCatalog($.props.catalog);
      const nextDraft = Controls.setAtPath($.model.draftProps, path, value);

      return applyValidatedProps($.model, catalog, nextDraft);
    },

    ChangedStringControl: ($, { path, value }) => {
      const catalog = asCatalog($.props.catalog);
      const nextDraft = Controls.setAtPath($.model.draftProps, path, value);

      return applyValidatedProps($.model, catalog, nextDraft);
    },

    ChangedNumberControl: ($, { path, raw }) => {
      const catalog = asCatalog($.props.catalog);
      const key = Controls.pathKey(path);
      const numberDrafts = { ...$.model.numberDrafts, [key]: raw };
      const trimmed = raw.trim();

      if (trimmed.length === 0) {
        return $.evolve({
          numberDrafts,
          controlErrors: {
            ...$.model.controlErrors,
            [key]: "Enter a finite number.",
          },
        });
      }

      const parsed = Number(trimmed);

      if (!Number.isFinite(parsed)) {
        return $.evolve({
          numberDrafts,
          controlErrors: {
            ...$.model.controlErrors,
            [key]: "Enter a finite number.",
          },
        });
      }

      const nextDraft = Controls.setAtPath($.model.draftProps, path, parsed);

      return applyValidatedProps($.model, catalog, nextDraft, {
        numberDrafts,
        controlErrors: withoutKey($.model.controlErrors, key),
      });
    },

    ChangedSelectControl: ($, { path, raw, isNumber }) => {
      const catalog = asCatalog($.props.catalog);
      const value = isNumber ? Number(raw) : raw;
      const nextDraft = Controls.setAtPath($.model.draftProps, path, value);

      return applyValidatedProps($.model, catalog, nextDraft);
    },

    ChangedJsonControl: ($, { path, raw }) => {
      const catalog = asCatalog($.props.catalog);
      const key = Controls.pathKey(path);
      const jsonDrafts = { ...$.model.jsonDrafts, [key]: raw };
      const parsed = Controls.parseJson(raw);

      if (Result.isFailure(parsed)) {
        return $.evolve({
          jsonDrafts,
          controlErrors: {
            ...$.model.controlErrors,
            [key]: parsed.failure,
          },
        });
      }

      const nextDraft = Controls.setAtPath($.model.draftProps, path, parsed.success);

      return applyValidatedProps($.model, catalog, nextDraft, {
        jsonDrafts,
        controlErrors: withoutKey($.model.controlErrors, key),
      });
    },

    ToggledPresence: ($, { path, present, absentKind, defaultValue }) => {
      const catalog = asCatalog($.props.catalog);
      const key = Controls.pathKey(path);
      const current = Controls.getAtPath($.model.draftProps, path);

      if (!present) {
        const lastPresentValues =
          current !== undefined && current !== null
            ? { ...$.model.lastPresentValues, [key]: current }
            : $.model.lastPresentValues;

        const absent = absentKind === "null" ? null : undefined;

        const nextDraft = Controls.setAtPath($.model.draftProps, path, absent, {
          omitUndefined: absentKind === "omit",
        });

        return applyValidatedProps($.model, catalog, nextDraft, {
          lastPresentValues,
          controlErrors: withoutKey($.model.controlErrors, key),
        });
      }

      const restored =
        key in $.model.lastPresentValues ? $.model.lastPresentValues[key] : defaultValue;

      const nextDraft = Controls.setAtPath($.model.draftProps, path, restored);

      return applyValidatedProps($.model, catalog, nextDraft, {
        controlErrors: withoutKey($.model.controlErrors, key),
      });
    },

    ClickedResetControls: ($) => {
      const catalog = asCatalog($.props.catalog);

      const activeEntry =
        $.model.selectedId !== null ? catalog.byId.get($.model.selectedId) : undefined;

      const descriptors =
        activeEntry !== undefined
          ? Controls.describeProps(activeEntry.case.component.definition.props)
          : [];

      return $.evolve({
        draftProps: $.model.initialProps,
        stageProps: $.model.initialProps,
        propsSeq: $.model.propsSeq + 1,
        jsonDrafts: buildJsonDrafts(descriptors, $.model.initialProps),
        numberDrafts: {},
        controlErrors: {},
      });
    },

    ClickedClearActivity: ($) => $.evolve({ activity: [] }),
  },
  view: (h, model) => {
    const catalog = asCatalog(h.props.catalog);
    const activeCase = model.selectedId !== null ? catalog.byId.get(model.selectedId) : undefined;

    const activeError =
      model.selectedId !== null ? catalog.errorsById.get(model.selectedId) : undefined;

    const filteredTree = Catalog.filterTree(catalog.tree, model.search);

    const descriptors =
      activeCase !== undefined
        ? Controls.describeProps(activeCase.case.component.definition.props)
        : [];

    const rootError = model.controlErrors.$root;

    const breadcrumbParts =
      activeCase !== undefined
        ? [...activeCase.folder, activeCase.componentName, activeCase.title]
        : activeError !== undefined
          ? [activeError.modulePath]
          : ["No case selected"];

    const eventsCount = model.activity.filter((item) => item.kind === "event").length;
    const constrained = model.viewport !== "responsive";

    return h.div
      .attr("data-storybook-workbench", "")
      .attr("data-storybook-chrome-theme", chromeThemeAttr(model.theme))
      .attr("data-storybook-isolated", model.isolated ? "true" : "false")
      .class("sb-shell")
      .children(
        !model.isolated &&
          model.sidebarOpen &&
          h.aside
            .class("sb-sidebar")
            .attr("aria-label", "Story catalog")
            .children(
              h.div
                .class("sb-sidebar-header sb-bar")
                .children(
                  h.span.class("sb-brand").children(h.props.title),
                  h.span
                    .class("sb-count sb-total-count")
                    .attr("title", "Cases")
                    .children(`${catalog.entries.length}`),
                ),
              h.div.class("sb-search-box").children(
                Icons.search(h, "sb-search-icon"),
                h.input
                  .ref(searchInputRef)
                  .attr("type", "search")
                  .attr("placeholder", "Filter cases")
                  .attr("aria-label", "Filter cases")
                  .attr("spellcheck", "false")
                  .class("sb-search-input")
                  .value(model.search)
                  .on("input", ({ value }) => WorkbenchMessage.ChangedSearch({ value })),
                model.search.length > 0
                  ? h.button
                      .attr("type", "button")
                      .class("sb-search-clear")
                      .attr("aria-label", "Clear search")
                      .on("click", WorkbenchMessage.ClearedSearch())
                      .children(Icons.close(h))
                  : h.span.class("sb-kbd").attr("aria-hidden", "true").children("/"),
              ),
              h.nav
                .class("sb-tree")
                .children(
                  filteredTree.length > 0
                    ? h.div.children(...renderTreeNodes(h, filteredTree, model, 0))
                    : h.div
                        .class("sb-empty-tree")
                        .children(
                          catalog.entries.length === 0 && catalog.errors.length === 0
                            ? "No cases found."
                            : "No matching cases.",
                        ),
                ),
            ),

        h.div.class("sb-main").children(
          !model.isolated
            ? h.header.class("sb-toolbar sb-bar").children(
                h.div.class("sb-toolbar-left").children(
                  h.button
                    .attr("type", "button")
                    .class("sb-tool-btn sb-icon-btn")
                    .attr("aria-label", model.sidebarOpen ? "Collapse sidebar" : "Expand sidebar")
                    .attr("aria-pressed", model.sidebarOpen ? "true" : "false")
                    .on("click", WorkbenchMessage.ToggledSidebar())
                    .children(Icons.sidebar(h)),
                  h.span.class("sb-toolbar-divider").attr("aria-hidden", "true"),
                  h.div
                    .class("sb-breadcrumb")
                    .children(
                      ...breadcrumbParts.flatMap((part, idx) =>
                        idx === 0
                          ? [h.span.key(`crumb-${idx}`).class("sb-crumb").children(part)]
                          : [
                              h.span
                                .key(`sep-${idx}`)
                                .class("sb-crumb-sep")
                                .attr("aria-hidden", "true")
                                .children("/"),
                              h.span.key(`crumb-${idx}`).class("sb-crumb").children(part),
                            ],
                      ),
                    ),
                ),
                h.div.class("sb-toolbar-right").children(
                  h.button
                    .attr("type", "button")
                    .class("sb-tool-btn")
                    .disabled(activeCase === undefined)
                    .on("click", WorkbenchMessage.ClickedRemount())
                    .children(Icons.remount(h), h.span.children("Remount")),
                  h.label.class("sb-select-wrap sb-select-wrap-tool").children(
                    h.span.class("sb-sr-only").children("Viewport"),
                    Icons.viewport(h, model.viewport, "sb-select-lead"),
                    h.select
                      .class("sb-tool-select")
                      .attr("aria-label", "Viewport")
                      .value(model.viewport)
                      .on("change", ({ value }) => {
                        const vp: Viewport =
                          value === "375" || value === "768" || value === "1280"
                            ? value
                            : "responsive";

                        return WorkbenchMessage.ChangedViewport({ viewport: vp });
                      })
                      .children(
                        ...(["responsive", "375", "768", "1280"] as const).map((vp) =>
                          h.option.key(vp).attr("value", vp).children(viewportLabel(vp)),
                        ),
                      ),
                    Icons.chevronDown(h, "sb-select-caret"),
                  ),
                  h.label.class("sb-select-wrap sb-select-wrap-tool").children(
                    h.span.class("sb-sr-only").children("Theme"),
                    Icons.theme(h, model.theme, "sb-select-lead"),
                    h.select
                      .class("sb-tool-select")
                      .attr("aria-label", "Theme")
                      .value(model.theme)
                      .on("change", ({ value }) => {
                        const nextTheme: Stage.StageTheme =
                          value === "light" || value === "dark" || value === "grid"
                            ? value
                            : "system";

                        return WorkbenchMessage.ChangedTheme({ theme: nextTheme });
                      })
                      .children(
                        ...(["system", "light", "dark", "grid"] as const).map((t) =>
                          h.option.key(t).attr("value", t).children(themeLabel(t)),
                        ),
                      ),
                    Icons.chevronDown(h, "sb-select-caret"),
                  ),
                  h.span.class("sb-toolbar-divider").attr("aria-hidden", "true"),
                  h.button
                    .attr("type", "button")
                    .class("sb-tool-btn")
                    .attr("aria-pressed", model.isolated ? "true" : "false")
                    .on("click", WorkbenchMessage.ToggledIsolated())
                    .children(Icons.expand(h), h.span.children("Isolated")),
                ),
              )
            : h.button
                .attr("type", "button")
                .class("sb-exit-isolated")
                .on("click", WorkbenchMessage.ToggledIsolated())
                .children(Icons.collapse(h), h.span.children("Exit isolated")),

          h.div.class("sb-workspace").children(
            h.div
              .class(constrained ? "sb-stage-area sb-stage-area-constrained" : "sb-stage-area")
              .children(
                activeError !== undefined
                  ? h.div
                      .class("sb-module-error")
                      .attr("role", "alert")
                      .children(
                        h.div.class("sb-module-error-kicker").children("Module failed to load"),
                        h.h2.class("sb-module-error-title").children(activeError.modulePath),
                        h.pre.class("sb-code-block").children(activeError.prettyCause),
                      )
                  : activeCase === undefined
                    ? h.div
                        .class("sb-empty-stage")
                        .children("Select a case from the sidebar to render it on the stage.")
                    : h.div
                        .class("sb-stage-frame")
                        .style({ width: viewportWidthPx(model.viewport) })
                        .children(
                          h.div
                            .class("sb-stage-measure")
                            .attr("aria-hidden", "true")
                            .children(
                              h.span
                                .class("sb-stage-measure-label")
                                .children(constrained ? `${model.viewport} px` : ""),
                            ),
                          h.iframe
                            .attr("data-storybook-stage", "")
                            .attr("title", `Stage: ${activeCase.componentName}/${activeCase.title}`)
                            .class("sb-stage-iframe")
                            .onMount(
                              Stage.IframeMount({
                                caseId: activeCase.id,
                                remountSeq: model.remountSeq,
                                propsSeq: model.propsSeq,
                                theme: model.theme,
                                activeCase: activeCase.case,
                                propsOverride: model.stageProps,
                                styles: [...h.props.styles],
                                stylesheets: [...h.props.stylesheets],
                                config: h.props.stageConfig,
                              }).pipe(
                                Ui.Mount.map((event) => WorkbenchMessage.StageReported({ event })),
                              ),
                            ),
                        ),
              ),
          ),
        ),
        !model.isolated &&
          h.aside
            .class("sb-inspector")
            .attr("aria-label", "Inspector")
            .children(
              UiKit.Tabs(h, {
                props: {
                  value: model.inspectorTab,
                  tabs: [{ value: "controls" }, { value: "activity" }],
                },
                onEmit: {
                  Selected: ({ value }) =>
                    WorkbenchMessage.SelectedInspectorTab({
                      tab: value === "activity" ? "activity" : "controls",
                    }),
                },
                view: (tabs) =>
                  tabs.root(h.div.class("sb-tabs-root")).children(
                    h.div.class("sb-tabs-bar sb-bar").children(
                      tabs.list(h.div.class("sb-tabs-list")).children(
                        tabs
                          .tab({
                            element: h.button.attr("type", "button").class("sb-tab"),
                            value: "controls",
                          })
                          .children(h.span.children("Controls")),
                        tabs
                          .tab({
                            element: h.button.attr("type", "button").class("sb-tab"),
                            value: "activity",
                          })
                          .children(
                            h.span.children("Activity"),
                            eventsCount > 0 &&
                              h.span.class("sb-tab-count").children(String(eventsCount)),
                          ),
                      ),
                      model.inspectorTab === "controls"
                        ? h.button
                            .attr("type", "button")
                            .class("sb-tool-btn sb-panel-action")
                            .disabled(activeCase === undefined)
                            .on("click", WorkbenchMessage.ClickedResetControls())
                            .children(Icons.reset(h), h.span.children("Reset"))
                        : h.button
                            .attr("type", "button")
                            .class("sb-tool-btn sb-panel-action")
                            .disabled(model.activity.length === 0)
                            .on("click", WorkbenchMessage.ClickedClearActivity())
                            .children(Icons.clear(h), h.span.children("Clear")),
                    ),

                    tabs
                      .panel({ element: h.div.class("sb-tab-panel"), value: "controls" })
                      ?.children(
                        rootError !== undefined &&
                          h.div
                            .class("sb-root-error")
                            .attr("role", "alert")
                            .children(
                              h.div
                                .class("sb-root-error-title")
                                .children(Icons.alert(h), h.span.children("Props rejected")),
                              h.pre.class("sb-root-error-body").children(rootError),
                            ),
                        activeCase === undefined
                          ? h.div.class("sb-panel-empty").children("No active case.")
                          : descriptors.length === 0
                            ? h.div
                                .class("sb-panel-empty")
                                .children("This component takes no props.")
                            : h.div
                                .class("sb-controls-list")
                                .children(
                                  ...descriptors.map((descriptor) =>
                                    renderControlField(h, descriptor, model),
                                  ),
                                ),
                      ),

                    tabs
                      .panel({ element: h.div.class("sb-tab-panel"), value: "activity" })
                      ?.children(
                        model.stageFailure !== null &&
                          h.div
                            .class("sb-root-error")
                            .attr("role", "alert")
                            .children(
                              h.div
                                .class("sb-root-error-title")
                                .children(
                                  Icons.alert(h),
                                  h.span.children(`Failure in ${model.stageFailure.location}`),
                                ),
                              h.pre
                                .class("sb-root-error-body")
                                .children(model.stageFailure.prettyCause),
                            ),
                        h.section
                          .class("sb-activity-section")
                          .children(
                            h.div
                              .class("sb-section-heading")
                              .children(
                                h.span.children("Model snapshot"),
                                model.hasModelSnapshot && h.span.class("sb-live").children("Live"),
                              ),
                            h.pre
                              .class("sb-code-block")
                              .children(
                                model.hasModelSnapshot
                                  ? Controls.formatJson(model.modelSnapshot)
                                  : "—",
                              ),
                          ),
                        h.section.class("sb-activity-section").children(
                          h.div
                            .class("sb-section-heading")
                            .children(
                              h.span.children("Events & updates"),
                              model.activity.length > 0 &&
                                h.span.class("sb-count").children(String(model.activity.length)),
                            ),
                          model.activity.length === 0
                            ? h.div
                                .class("sb-panel-empty")
                                .children("Interact with the component to record activity.")
                            : h.ol.class("sb-activity-list").children(
                                ...model.activity.map((item) =>
                                  h.li
                                    .key(String(item.id))
                                    .class(`sb-activity-item sb-activity-${item.kind}`)
                                    .children(
                                      h.div
                                        .class("sb-activity-meta")
                                        .children(
                                          h.span
                                            .class("sb-activity-kind")
                                            .attr("title", item.kind)
                                            .children(activityTag(item.kind)),
                                          h.span.class("sb-activity-label").children(item.label),
                                          h.span
                                            .class("sb-activity-component")
                                            .children(item.component),
                                        ),
                                      h.pre.class("sb-activity-detail").children(item.detail),
                                    ),
                                ),
                              ),
                        ),
                      ),
                  ),
              }),
            ),
      );
  },
});

const LIGHT_TOKENS = `
  --sb-canvas: #f6f6f4;
  --sb-surface: #ffffff;
  --sb-hover: #f2f2ef;
  --sb-pressed: #e9e9e5;
  --sb-border: #e4e4e0;
  --sb-border-strong: #cdcdc8;
  --sb-ink: #111110;
  --sb-ink-2: #575753;
  --sb-ink-3: #8c8c87;
  --sb-on-ink: #ffffff;
  --sb-accent: #e03e1a;
  --sb-danger: #c4162a;
  --sb-danger-wash: #fbefef;
  --sb-measure: #8c8c87;
  color-scheme: light;
`;

const DARK_TOKENS = `
  --sb-canvas: #0d0d0d;
  --sb-surface: #141413;
  --sb-hover: #1c1c1a;
  --sb-pressed: #242422;
  --sb-border: #282825;
  --sb-border-strong: #3b3b37;
  --sb-ink: #ededeb;
  --sb-ink-2: #9a9a95;
  --sb-ink-3: #666661;
  --sb-on-ink: #0d0d0d;
  --sb-accent: #ff5533;
  --sb-danger: #ff5f6d;
  --sb-danger-wash: #22100f;
  --sb-measure: #75756f;
  color-scheme: dark;
`;

const W = "[data-storybook-workbench]";

const CHROME_CSS = `
${W} {
${LIGHT_TOKENS}
  --sb-font: "Helvetica Neue", Helvetica, "Inter", "Segoe UI", Arial, sans-serif;
  --sb-mono: "SF Mono", ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace;
  --sb-bar: 40px;
  --sb-control: 28px;
  --sb-radius: 3px;

  display: flex;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: var(--sb-canvas);
  color: var(--sb-ink);
  font-family: var(--sb-font);
  font-size: 13px;
  line-height: 18px;
  font-synthesis: none;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  box-sizing: border-box;
}
${W} *,
${W} *::before,
${W} *::after {
  box-sizing: border-box;
}
${W}[data-storybook-chrome-theme="dark"] {
${DARK_TOKENS}
}
@media (prefers-color-scheme: dark) {
  ${W}[data-storybook-chrome-theme="system"] {
${DARK_TOKENS}
  }
}
${W} :focus {
  outline: none;
}
${W} :focus-visible {
  outline: 2px solid var(--sb-accent);
  outline-offset: 1px;
}
${W} button {
  -webkit-tap-highlight-color: transparent;
}
${W} .sb-icon {
  display: block;
  flex-shrink: 0;
  overflow: visible;
}

/* Bars: one 40px datum across sidebar, toolbar and inspector. The rule is an
   inset shadow so the 40px content box stays even and 28px controls centre on
   whole pixels. */
${W} .sb-bar {
  height: var(--sb-bar);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  box-shadow: inset 0 -1px 0 var(--sb-border);
  background: var(--sb-surface);
}
${W} .sb-count {
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  color: var(--sb-ink-2);
}

/* Sidebar */
${W} .sb-sidebar {
  width: 260px;
  min-width: 220px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--sb-surface);
  border-right: 1px solid var(--sb-border);
}
${W} .sb-sidebar-header {
  padding: 0 12px;
  justify-content: space-between;
  gap: 12px;
}
${W} .sb-brand {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.005em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
${W} .sb-search-box {
  position: relative;
  height: 36px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  box-shadow: inset 0 -1px 0 var(--sb-border);
  color: var(--sb-ink-3);
}
${W} .sb-search-box:focus-within {
  box-shadow: inset 0 -2px 0 var(--sb-accent);
  color: var(--sb-ink);
}
${W} .sb-search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--sb-ink);
  font: inherit;
  font-size: 13px;
  outline: none;
  -webkit-appearance: none;
  appearance: none;
}
${W} .sb-search-input::placeholder {
  color: var(--sb-ink-3);
}
${W} .sb-search-input::-webkit-search-cancel-button,
${W} .sb-search-input::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
}
${W} .sb-search-input:focus-visible {
  outline: none;
}
${W} .sb-kbd {
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid var(--sb-border-strong);
  border-radius: 2px;
  font-family: var(--sb-mono);
  font-size: 10px;
  line-height: 1;
  color: var(--sb-ink-2);
}
${W} .sb-search-clear {
  width: 20px;
  height: 20px;
  margin-right: -2px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: none;
  border-radius: 2px;
  background: transparent;
  color: var(--sb-ink-2);
  cursor: pointer;
}
${W} .sb-search-clear:hover {
  background: var(--sb-hover);
  color: var(--sb-ink);
}
${W} .sb-tree {
  flex: 1;
  overflow-y: auto;
  padding: 8px 0 24px;
}
${W} .sb-tree-folder + .sb-tree-folder {
  margin-top: 8px;
}
${W} .sb-tree-toggle,
${W} .sb-case-item,
${W} .sb-error-item {
  position: relative;
  width: 100%;
  height: 28px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  border: none;
  background: transparent;
  color: var(--sb-ink);
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  text-align: left;
  cursor: pointer;
}
${W} .sb-tree-toggle:hover,
${W} .sb-case-item:hover,
${W} .sb-error-item:hover {
  background: var(--sb-hover);
}
${W} .sb-tree-toggle:focus-visible,
${W} .sb-case-item:focus-visible,
${W} .sb-error-item:focus-visible {
  outline-offset: -2px;
}
${W} .sb-chevron {
  color: var(--sb-ink-3);
  transition: transform 120ms ease;
}
${W} .sb-tree-toggle[aria-expanded="true"] > .sb-chevron {
  transform: rotate(90deg);
}
${W} .sb-folder-label {
  font-size: 10px;
  line-height: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sb-ink-2);
}
${W} .sb-component-label {
  flex: 1;
  min-width: 0;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
${W} .sb-case-item {
  color: var(--sb-ink-2);
}
${W} .sb-case-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
${W} .sb-case-item-active,
${W} .sb-case-item-active:hover {
  background: var(--sb-hover);
  color: var(--sb-ink);
  font-weight: 600;
}
${W} .sb-case-item-active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--sb-accent);
}
${W} .sb-error-item {
  color: var(--sb-danger);
}
${W} .sb-error-path {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--sb-mono);
  font-size: 11px;
}

/* Main column + toolbar */
${W} .sb-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
}
${W} .sb-toolbar {
  padding: 0 6px;
  justify-content: space-between;
  gap: 12px;
}
${W} .sb-toolbar-left,
${W} .sb-toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
${W} .sb-toolbar-right {
  flex-shrink: 0;
}
${W} .sb-toolbar-divider {
  width: 1px;
  height: 16px;
  margin: 0 2px;
  flex-shrink: 0;
  background: var(--sb-border);
}
${W} .sb-breadcrumb {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 4px;
  overflow: hidden;
  white-space: nowrap;
  color: var(--sb-ink-2);
}
${W} .sb-crumb {
  overflow: hidden;
  text-overflow: ellipsis;
}
${W} .sb-crumb:last-child {
  color: var(--sb-ink);
  font-weight: 600;
}
${W} .sb-crumb-sep {
  color: var(--sb-ink-3);
}
${W} .sb-tool-btn,
${W} .sb-tool-select {
  height: var(--sb-control);
  margin: 0;
  border: 1px solid var(--sb-border-strong);
  border-radius: var(--sb-radius);
  background: var(--sb-surface);
  color: var(--sb-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
  cursor: pointer;
  transition:
    background-color 80ms ease,
    border-color 80ms ease;
}
${W} .sb-tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 10px 0 8px;
  flex-shrink: 0;
  white-space: nowrap;
}
${W} .sb-tool-btn:hover:not(:disabled),
${W} .sb-tool-select:hover {
  background: var(--sb-hover);
  border-color: var(--sb-ink-3);
}
${W} .sb-tool-btn:active:not(:disabled) {
  background: var(--sb-pressed);
}
${W} .sb-tool-btn:disabled {
  color: var(--sb-ink-3);
  border-color: var(--sb-border);
  cursor: not-allowed;
}
${W} .sb-tool-btn[aria-pressed="true"] {
  background: var(--sb-ink);
  border-color: var(--sb-ink);
  color: var(--sb-on-ink);
}
${W} .sb-tool-btn[aria-pressed="true"]:hover:not(:disabled) {
  background: var(--sb-ink);
  border-color: var(--sb-ink);
  opacity: 0.88;
}
${W} .sb-icon-btn,
${W} .sb-icon-btn[aria-pressed] {
  width: var(--sb-control);
  padding: 0;
  border-color: transparent;
  background: transparent;
  color: var(--sb-ink-2);
}
${W} .sb-icon-btn:hover:not(:disabled),
${W} .sb-icon-btn[aria-pressed="true"]:hover:not(:disabled) {
  background: var(--sb-hover);
  border-color: transparent;
  color: var(--sb-ink);
  opacity: 1;
}

/* Selects: native control without the platform caret, plus an inset SVG
   caret. 29px right padding = 8px text gap + 12px caret + 8px inset + 1px
   border, so the label never meets the caret and the caret clears the border. */
${W} .sb-select-wrap {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
  color: var(--sb-ink);
}
${W} .sb-select-wrap-tool {
  flex-shrink: 0;
}
${W} .sb-tool-select,
${W} .sb-select {
  -webkit-appearance: none;
  -moz-appearance: none;
  appearance: none;
  padding: 0 29px 0 9px;
  text-overflow: ellipsis;
}
${W} .sb-tool-select {
  padding-left: 28px;
}
${W} .sb-select-caret,
${W} .sb-select-lead {
  position: absolute;
  top: 0;
  bottom: 0;
  margin: auto 0;
  pointer-events: none;
}
${W} .sb-select-caret {
  right: 9px;
  color: var(--sb-ink-2);
}
${W} .sb-select-lead {
  left: 8px;
  color: var(--sb-ink-2);
}
${W} .sb-select-wrap:hover .sb-select-caret,
${W} .sb-select-wrap:hover .sb-select-lead {
  color: var(--sb-ink);
}
${W} .sb-tool-select option,
${W} .sb-select option {
  background: var(--sb-surface);
  color: var(--sb-ink);
}

${W} .sb-exit-isolated {
  position: fixed;
  top: 12px;
  right: 12px;
  z-index: 50;
  height: var(--sb-control);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px 0 8px;
  border: 1px solid var(--sb-ink);
  border-radius: var(--sb-radius);
  background: var(--sb-ink);
  color: var(--sb-on-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
${W} .sb-exit-isolated:hover {
  opacity: 0.88;
}

/* Stage */
${W} .sb-workspace {
  flex: 1;
  min-height: 0;
  display: flex;
}
${W} .sb-stage-area {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  align-items: stretch;
  overflow: auto;
  background: var(--sb-surface);
}
${W} .sb-stage-area-constrained {
  padding: 12px 24px 24px;
  background: var(--sb-canvas);
}
${W} .sb-stage-frame {
  height: 100%;
  min-height: 0;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
${W} .sb-stage-measure {
  display: none;
}
${W} .sb-stage-area-constrained .sb-stage-measure {
  position: relative;
  height: 9px;
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-left: 1px solid var(--sb-measure);
  border-right: 1px solid var(--sb-measure);
  color: var(--sb-ink-2);
}
${W} .sb-stage-area-constrained .sb-stage-measure::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 4px;
  height: 1px;
  background: var(--sb-measure);
}
${W} .sb-stage-measure-label {
  position: relative;
  padding: 0 6px;
  background: var(--sb-canvas);
  font-family: var(--sb-mono);
  font-size: 10px;
  line-height: 12px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}
${W} .sb-stage-iframe {
  flex: 1;
  width: 100%;
  min-height: 0;
  border: none;
  display: block;
  background: var(--sb-surface);
}
${W} .sb-stage-area-constrained .sb-stage-iframe {
  border: 1px solid var(--sb-border-strong);
}
${W} .sb-empty-stage {
  margin: auto;
  max-width: 320px;
  color: var(--sb-ink-2);
  text-align: center;
}
${W} .sb-module-error {
  width: 100%;
  max-width: 760px;
  align-self: flex-start;
  margin: 24px;
  padding: 0 0 0 16px;
  border-left: 2px solid var(--sb-danger);
}
${W} .sb-module-error-kicker {
  font-size: 10px;
  line-height: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sb-danger);
}
${W} .sb-module-error-title {
  margin: 6px 0 12px;
  font-family: var(--sb-mono);
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  word-break: break-all;
}

/* Inspector */
${W} .sb-inspector {
  width: 340px;
  min-width: 280px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--sb-surface);
  border-left: 1px solid var(--sb-border);
}
${W} .sb-tabs-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
${W} .sb-tabs-bar {
  justify-content: space-between;
  padding: 0 6px 0 0;
}
${W} .sb-tabs-list {
  align-self: stretch;
  display: flex;
}
${W} .sb-tab {
  position: relative;
  height: 100%;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  border: none;
  background: transparent;
  color: var(--sb-ink-2);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
${W} .sb-tab:hover {
  color: var(--sb-ink);
}
${W} .sb-tab:focus-visible {
  outline-offset: -2px;
}
${W} .sb-tab[data-active] {
  color: var(--sb-ink);
  font-weight: 600;
  box-shadow: inset 0 -2px 0 var(--sb-ink);
}
${W} .sb-tab-count {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 2px;
  background: var(--sb-accent);
  color: #ffffff;
  font-family: var(--sb-mono);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
${W} .sb-panel-action {
  padding: 0 8px 0 7px;
}
${W} .sb-tab-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
${W} .sb-controls-list {
  display: flex;
  flex-direction: column;
}

/* Controls: ruled rows */
${W} .sb-control-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-bottom: 1px solid var(--sb-border);
}
${W} .sb-control-head {
  min-height: 20px;
  display: flex;
  align-items: center;
  gap: 8px;
}
${W} .sb-control-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--sb-mono);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
}
${W} .sb-control-kind {
  flex: 1;
  font-family: var(--sb-mono);
  font-size: 10px;
  line-height: 16px;
  color: var(--sb-ink-3);
}
${W} .sb-control-desc {
  margin: -2px 0 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--sb-ink-2);
}
${W} .sb-control-struct-fields {
  display: flex;
  flex-direction: column;
  margin: 2px 0 0 5px;
  padding-left: 12px;
  border-left: 1px solid var(--sb-border-strong);
}
${W} .sb-control-struct-fields > .sb-control-row {
  padding: 6px 0 8px;
  border-bottom: none;
}
${W} .sb-control-struct-fields > .sb-control-row:first-child {
  padding-top: 2px;
}
${W} .sb-control-struct-fields > .sb-control-row:last-child {
  padding-bottom: 2px;
}
${W} .sb-input,
${W} .sb-select,
${W} .sb-textarea {
  width: 100%;
  margin: 0;
  border: 1px solid var(--sb-border-strong);
  border-radius: var(--sb-radius);
  background: var(--sb-surface);
  color: var(--sb-ink);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  transition: border-color 80ms ease;
}
${W} .sb-input,
${W} .sb-select {
  height: var(--sb-control);
}
${W} .sb-input {
  padding: 0 9px;
}
${W} .sb-input-number {
  font-family: var(--sb-mono);
  font-variant-numeric: tabular-nums;
}
${W} .sb-select {
  cursor: pointer;
}
${W} .sb-textarea {
  display: block;
  padding: 6px 9px;
  font-family: var(--sb-mono);
  font-size: 11px;
  line-height: 16px;
  resize: vertical;
}
${W} .sb-input:hover,
${W} .sb-select:hover,
${W} .sb-textarea:hover {
  border-color: var(--sb-ink-3);
}
${W} .sb-input:focus,
${W} .sb-select:focus,
${W} .sb-textarea:focus {
  border-color: var(--sb-ink);
}
${W} .sb-input:focus-visible,
${W} .sb-select:focus-visible,
${W} .sb-textarea:focus-visible {
  outline: 1px solid var(--sb-ink);
  outline-offset: -2px;
}
${W} [aria-invalid="true"],
${W} [aria-invalid="true"]:hover,
${W} [aria-invalid="true"]:focus {
  border-color: var(--sb-danger);
}
${W} [aria-invalid="true"]:focus-visible {
  outline-color: var(--sb-danger);
}
${W} .sb-control-absent {
  height: var(--sb-control);
  display: flex;
  align-items: center;
  padding: 0 9px;
  border: 1px dashed var(--sb-border-strong);
  border-radius: var(--sb-radius);
  color: var(--sb-ink-3);
  font-family: var(--sb-mono);
  font-size: 11px;
}

/* Switches. Track 28×16 = 1px border + 2px inset + 10px thumb + 2px inset +
   1px border vertically; the small track is 24×14 with an 8px thumb. */
${W} .sb-switch-row,
${W} .sb-presence-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  cursor: pointer;
}
${W} .sb-presence-toggle {
  flex-shrink: 0;
  gap: 6px;
}
${W} .sb-switch {
  position: relative;
  width: 28px;
  height: 16px;
  margin: 0;
  padding: 0;
  flex-shrink: 0;
  border: 1px solid var(--sb-border-strong);
  border-radius: 2px;
  background: var(--sb-surface);
  cursor: pointer;
  transition:
    background-color 100ms ease,
    border-color 100ms ease;
}
${W} .sb-switch-sm {
  width: 24px;
  height: 14px;
}
${W} .sb-switch:hover {
  border-color: var(--sb-ink-3);
}
${W} .sb-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 10px;
  height: 10px;
  border-radius: 1px;
  background: var(--sb-ink-3);
  transition:
    transform 120ms ease,
    background-color 100ms ease;
}
${W} .sb-switch-sm .sb-switch-thumb {
  width: 8px;
  height: 8px;
}
${W} .sb-switch[data-checked] {
  background: var(--sb-ink);
  border-color: var(--sb-ink);
}
${W} .sb-switch[data-checked] .sb-switch-thumb {
  background: var(--sb-on-ink);
  transform: translateX(12px);
}
${W} .sb-switch-sm[data-checked] .sb-switch-thumb {
  transform: translateX(10px);
}
${W} .sb-switch-value {
  font-family: var(--sb-mono);
  font-size: 11px;
  line-height: 16px;
  color: var(--sb-ink-2);
}
${W} .sb-presence-toggle .sb-switch-value {
  min-width: 56px;
  font-size: 10px;
  color: var(--sb-ink-3);
}
${W} .sb-control-error {
  margin: 0;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--sb-danger);
  font-size: 12px;
  line-height: 16px;
}
${W} .sb-control-error-icon {
  margin-top: 2px;
}
${W} .sb-root-error {
  margin: 0;
  padding: 10px 12px 12px 10px;
  border-bottom: 1px solid var(--sb-border);
  border-left: 2px solid var(--sb-danger);
  background: var(--sb-danger-wash);
}
${W} .sb-root-error-title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--sb-danger);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
}
${W} .sb-root-error-body {
  margin: 6px 0 0;
  font-family: var(--sb-mono);
  font-size: 11px;
  line-height: 16px;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--sb-ink);
}

/* Activity ledger */
${W} .sb-activity-section {
  border-bottom: 1px solid var(--sb-border);
}
${W} .sb-activity-section:last-child {
  border-bottom: none;
}
${W} .sb-section-heading {
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
  border-bottom: 1px solid var(--sb-border);
  font-size: 10px;
  line-height: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sb-ink-2);
}
${W} .sb-live {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--sb-accent);
}
${W} .sb-live::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sb-accent);
}
${W} .sb-code-block {
  margin: 0;
  padding: 10px 12px 12px;
  background: var(--sb-canvas);
  font-family: var(--sb-mono);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-x: auto;
  color: var(--sb-ink);
}
${W} .sb-module-error .sb-code-block {
  padding: 12px;
  border: 1px solid var(--sb-border);
}
${W} .sb-activity-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
${W} .sb-activity-item {
  padding: 8px 12px 10px;
  border-bottom: 1px solid var(--sb-border);
}
${W} .sb-activity-item:last-child {
  border-bottom: none;
}
${W} .sb-activity-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 18px;
}
${W} .sb-activity-kind {
  width: 52px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid currentColor;
  border-radius: 2px;
  font-family: var(--sb-mono);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.06em;
  color: var(--sb-ink-2);
}
${W} .sb-activity-event .sb-activity-kind {
  color: var(--sb-accent);
}
${W} .sb-activity-update .sb-activity-kind {
  color: var(--sb-ink);
}
${W} .sb-activity-props-changed .sb-activity-kind {
  color: var(--sb-ink-3);
}
${W} .sb-activity-failed .sb-activity-kind,
${W} .sb-activity-layer-failed .sb-activity-kind {
  border-color: var(--sb-danger);
  background: var(--sb-danger);
  color: #ffffff;
}
${W} .sb-activity-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
}
${W} .sb-activity-component {
  flex-shrink: 0;
  font-family: var(--sb-mono);
  font-size: 11px;
  line-height: 16px;
  color: var(--sb-ink-3);
}
${W} .sb-activity-detail {
  margin: 4px 0 0 60px;
  font-family: var(--sb-mono);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--sb-ink-2);
}
${W} .sb-empty-tree,
${W} .sb-panel-empty {
  padding: 16px 12px;
  color: var(--sb-ink-2);
  font-size: 12px;
  line-height: 16px;
}
${W} .sb-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@media (prefers-reduced-motion: reduce) {
  ${W} *,
  ${W} *::before,
  ${W} *::after {
    transition: none !important;
  }
}
`;

const injectOuterChromeStyles = (doc: Document): void => {
  if (doc.querySelector("style[data-storybook-chrome]") !== null) return;

  const style = doc.createElement("style");

  style.setAttribute("data-storybook-chrome", "");
  style.textContent = CHROME_CSS;
  doc.head.append(style);
};

export interface MountOptions {
  readonly title?: string | undefined;
  readonly styles?: ReadonlyArray<string> | undefined;
  readonly stylesheets?: ReadonlyArray<string> | undefined;
  readonly setup?: Stage.SetupHook | undefined;
  readonly layer?: Layer.Layer<never, never, never> | undefined;
  readonly syncUrl?: boolean | undefined;
}

export interface MountedStorybook {
  readonly catalog: Catalog.Catalog;
  readonly root: Ui.Renderer.Root<WorkbenchModel, WorkbenchMessage, WorkbenchProps>;
}

export const mount: (
  source: Catalog.Source,
  container: Element,
  options?: MountOptions,
) => Effect.Effect<MountedStorybook, never, Scope.Scope> = Effect.fnUntraced(function* (
  source: Catalog.Source,
  container: Element,
  options?: MountOptions,
) {
  const doc = container.ownerDocument;

  yield* Effect.sync(() => {
    injectOuterChromeStyles(doc);
  });

  const catalog = yield* Catalog.load(source);
  const search = doc.defaultView?.location?.search ?? "";
  const urlState = parseUrlState(search);
  const title = options?.title ?? "Effect UI Storybook";

  const root = yield* UiHtml.BrowserHost.mountEffect(
    Workbench,
    {
      catalog,
      title,
      styles: [...(options?.styles ?? [])],
      stylesheets: [...(options?.stylesheets ?? [])],
      stageConfig: {
        setup: options?.setup,
        layer: options?.layer,
      },
      initialCaseId: urlState.caseId,
      initialViewport: urlState.viewport,
      initialTheme: urlState.theme,
      initialIsolated: urlState.isolated,
      syncUrl: options?.syncUrl ?? true,
    },
    container,
    { head: false },
  );

  return { catalog, root };
});

export const layer = (
  source: Catalog.Source,
  container: Element,
  options?: MountOptions,
): Layer.Layer<never> => Layer.effectDiscard(mount(source, container, options));
