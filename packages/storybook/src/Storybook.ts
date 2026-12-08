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

const renderTreeNodes = (
  h: HtmlHelper,
  nodes: ReadonlyArray<Catalog.TreeNode>,
  model: WorkbenchModel,
  depth: number,
): ReadonlyArray<Ui.View.Content<WorkbenchMessage>> => {
  const searchActive = model.search.trim().length > 0;
  const collapsed = new Set(model.collapsedIds);

  return nodes.map((node) => {
    switch (node._tag) {
      case "Folder": {
        const isOpen = searchActive || !collapsed.has(node.id);

        return h.div
          .key(node.id)
          .class("sb-tree-group")
          .children(
            h.button
              .attr("type", "button")
              .class("sb-tree-toggle")
              .attr("aria-expanded", isOpen ? "true" : "false")
              .style({ paddingLeft: `${10 + depth * 12}px` })
              .on("click", WorkbenchMessage.ToggledCollapse({ id: node.id }))
              .children(
                h.span.class("sb-chevron").children(isOpen ? "▾" : "▸"),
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
              .style({ paddingLeft: `${10 + depth * 12}px` })
              .on("click", WorkbenchMessage.ToggledCollapse({ id: node.id }))
              .children(
                h.span.class("sb-chevron").children(isOpen ? "▾" : "▸"),
                h.span.class("sb-component-label").children(node.label),
                h.span.class("sb-count-badge").children(String(node.cases.length)),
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
                    .style({ paddingLeft: `${24 + depth * 12}px` })
                    .on("click", WorkbenchMessage.SelectedEntry({ id: entry.id }))
                    .children(
                      h.span.class("sb-case-dot").children("•"),
                      h.span.class("sb-case-title").children(entry.title),
                    );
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
          .style({ paddingLeft: `${12 + depth * 12}px` })
          .on("click", WorkbenchMessage.SelectedEntry({ id: node.entry.id }))
          .children(
            h.span.class("sb-error-badge").children("!"),
            h.span.class("sb-error-path").children(node.entry.modulePath),
          );
      }
    }
  });
};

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

  const presenceToggle =
    canBeAbsent &&
    UiKit.Switch(h, {
      props: { checked: !isAbsent },
      onToggle: ({ checked }) =>
        WorkbenchMessage.ToggledPresence({
          path: [...descriptor.path],
          present: checked,
          absentKind: absentKindFor(descriptor.presence),
          defaultValue: Controls.defaultValueFor(descriptor),
        }),
      view: (parts) =>
        h.label
          .class("sb-presence-toggle")
          .children(
            parts
              .root(
                h.button
                  .attr("type", "button")
                  .class("sb-switch sb-switch-sm")
                  .attr("aria-label", `Toggle ${descriptor.label}`),
              )
              .children(parts.thumb(h.span.class("sb-switch-thumb"))),
            h.span
              .class("sb-presence-label")
              .children(isAbsent ? absentLabelFor(descriptor.presence) : "set"),
          ),
    });

  if (descriptor._tag === "Struct") {
    return h.fieldset
      .key(key)
      .class("sb-control-struct")
      .children(
        h.legend
          .class("sb-control-struct-legend")
          .children(h.span.children(descriptor.label), presenceToggle),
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

        inputNode = UiKit.Switch(h, {
          props: { checked },
          onToggle: ({ checked: nextChecked }) =>
            WorkbenchMessage.ChangedBooleanControl({
              path: [...descriptor.path],
              value: nextChecked,
            }),
          view: (parts) =>
            h.label
              .class("sb-switch-row")
              .children(
                parts
                  .root(
                    h.button
                      .attr("type", "button")
                      .class("sb-switch")
                      .attr("aria-label", descriptor.label),
                  )
                  .children(parts.thumb(h.span.class("sb-switch-thumb"))),
                h.span.class("sb-switch-value").children(checked ? "true" : "false"),
              ),
        });
        break;
      }

      case "String": {
        const strValue = Predicate.isString(currentValue) ? currentValue : "";

        inputNode = h.input
          .attr("type", "text")
          .attr("aria-label", descriptor.label)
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
          .class("sb-input")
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

        inputNode = h.select
          .attr("aria-label", descriptor.label)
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
              h.option.key(String(opt.value)).attr("value", String(opt.value)).children(opt.label),
            ),
          );
        break;
      }

      case "Json": {
        const rawText =
          model.jsonDrafts[key] ??
          (currentValue === undefined ? "" : Controls.formatJson(currentValue));

        inputNode = h.textarea
          .attr("aria-label", descriptor.label)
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
      h.div
        .class("sb-control-head")
        .children(h.span.class("sb-control-label").children(descriptor.label), presenceToggle),
      descriptor.description !== undefined &&
        h.p.class("sb-control-desc").children(descriptor.description),
      inputNode,
      fieldError !== undefined &&
        h.p.class("sb-control-error").attr("role", "alert").children(fieldError),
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
                .class("sb-sidebar-header")
                .children(
                  h.span.class("sb-brand").children(h.props.title),
                  h.span.class("sb-total-badge").children(`${catalog.entries.length}`),
                ),
              h.div.class("sb-search-box").children(
                h.input
                  .ref(searchInputRef)
                  .attr("type", "search")
                  .attr("placeholder", "Filter cases… (/)")
                  .attr("aria-label", "Filter cases")
                  .class("sb-search-input")
                  .value(model.search)
                  .on("input", ({ value }) => WorkbenchMessage.ChangedSearch({ value })),
                model.search.length > 0 &&
                  h.button
                    .attr("type", "button")
                    .class("sb-search-clear")
                    .attr("aria-label", "Clear search")
                    .on("click", WorkbenchMessage.ClearedSearch())
                    .children("×"),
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
            ? h.header.class("sb-toolbar").children(
                h.div.class("sb-toolbar-left").children(
                  h.button
                    .attr("type", "button")
                    .class("sb-tool-btn")
                    .attr("aria-label", model.sidebarOpen ? "Collapse sidebar" : "Expand sidebar")
                    .attr("aria-pressed", model.sidebarOpen ? "true" : "false")
                    .on("click", WorkbenchMessage.ToggledSidebar())
                    .children(model.sidebarOpen ? "◧" : "☰"),
                  h.div
                    .class("sb-breadcrumb")
                    .children(
                      ...breadcrumbParts.flatMap((part, idx) =>
                        idx === 0
                          ? [h.span.key(`crumb-${idx}`).class("sb-crumb").children(part)]
                          : [
                              h.span.key(`sep-${idx}`).class("sb-crumb-sep").children("/"),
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
                    .children("Remount"),
                  h.label.class("sb-toolbar-field").children(
                    h.span.class("sb-sr-only").children("Viewport"),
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
                  ),
                  h.label.class("sb-toolbar-field").children(
                    h.span.class("sb-sr-only").children("Theme"),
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
                  ),
                  h.button
                    .attr("type", "button")
                    .class("sb-tool-btn")
                    .attr("aria-pressed", model.isolated ? "true" : "false")
                    .on("click", WorkbenchMessage.ToggledIsolated())
                    .children("Isolated"),
                ),
              )
            : h.button
                .attr("type", "button")
                .class("sb-exit-isolated")
                .on("click", WorkbenchMessage.ToggledIsolated())
                .children("Exit isolated"),

          h.div.class("sb-workspace").children(
            h.div.class("sb-stage-area").children(
              activeError !== undefined
                ? h.div
                    .class("sb-module-error")
                    .attr("role", "alert")
                    .children(
                      h.h2
                        .class("sb-module-error-title")
                        .children(`Failed to load ${activeError.modulePath}`),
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
                        h.div.class("sb-tabs-bar").children(
                          tabs.list(h.div.class("sb-tabs-list")).children(
                            tabs
                              .tab({
                                element: h.button.attr("type", "button").class("sb-tab"),
                                value: "controls",
                              })
                              .children("Controls"),
                            tabs
                              .tab({
                                element: h.button.attr("type", "button").class("sb-tab"),
                                value: "activity",
                              })
                              .children(eventsCount > 0 ? `Activity (${eventsCount})` : "Activity"),
                          ),
                          model.inspectorTab === "controls"
                            ? h.button
                                .attr("type", "button")
                                .class("sb-panel-action")
                                .disabled(activeCase === undefined)
                                .on("click", WorkbenchMessage.ClickedResetControls())
                                .children("Reset")
                            : h.button
                                .attr("type", "button")
                                .class("sb-panel-action")
                                .disabled(model.activity.length === 0)
                                .on("click", WorkbenchMessage.ClickedClearActivity())
                                .children("Clear"),
                        ),

                        tabs
                          .panel({ element: h.div.class("sb-tab-panel"), value: "controls" })
                          ?.children(
                            rootError !== undefined &&
                              h.div
                                .class("sb-root-error")
                                .attr("role", "alert")
                                .children(rootError),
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
                                  h.strong.children(`Failure in ${model.stageFailure.location}`),
                                  h.pre
                                    .class("sb-code-block")
                                    .children(model.stageFailure.prettyCause),
                                ),
                            h.div
                              .class("sb-activity-section")
                              .children(
                                h.div.class("sb-section-heading").children("Model snapshot"),
                                h.pre
                                  .class("sb-code-block")
                                  .children(
                                    model.hasModelSnapshot
                                      ? Controls.formatJson(model.modelSnapshot)
                                      : "—",
                                  ),
                              ),
                            h.div.class("sb-activity-section").children(
                              h.div.class("sb-section-heading").children("Events & updates"),
                              model.activity.length === 0
                                ? h.div
                                    .class("sb-panel-empty")
                                    .children("Interact with the component to record activity.")
                                : h.div.class("sb-activity-list").children(
                                    ...model.activity.map((item) =>
                                      h.div
                                        .key(String(item.id))
                                        .class(`sb-activity-item sb-activity-${item.kind}`)
                                        .children(
                                          h.div
                                            .class("sb-activity-meta")
                                            .children(
                                              h.span.class("sb-activity-kind").children(item.kind),
                                              h.span
                                                .class("sb-activity-label")
                                                .children(item.label),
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
          ),
        ),
      );
  },
});

const CHROME_CSS = `
[data-storybook-workbench] {
  --sb-bg: #f6f7f9;
  --sb-surface: #ffffff;
  --sb-surface-muted: #f1f3f6;
  --sb-border: #dfe3ea;
  --sb-text: #111827;
  --sb-text-muted: #5b6472;
  --sb-accent: #2563eb;
  --sb-accent-soft: rgba(37, 99, 235, 0.12);
  --sb-danger: #dc2626;
  --sb-danger-soft: rgba(220, 38, 38, 0.1);
  --sb-event: #059669;
  --sb-command: #7c3aed;
  --sb-font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --sb-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  display: flex;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: var(--sb-bg);
  color: var(--sb-text);
  font-family: var(--sb-font);
  font-size: 13px;
  line-height: 1.4;
  box-sizing: border-box;
}
[data-storybook-workbench] *,
[data-storybook-workbench] *::before,
[data-storybook-workbench] *::after {
  box-sizing: border-box;
}
[data-storybook-workbench][data-storybook-chrome-theme="dark"] {
  --sb-bg: #0c0e13;
  --sb-surface: #141821;
  --sb-surface-muted: #1b212d;
  --sb-border: #262e3d;
  --sb-text: #f3f4f6;
  --sb-text-muted: #9aa4b5;
  --sb-accent: #60a5fa;
  --sb-accent-soft: rgba(96, 165, 250, 0.16);
  --sb-danger: #f87171;
  --sb-danger-soft: rgba(248, 113, 113, 0.14);
  --sb-event: #34d399;
  --sb-command: #a78bfa;
}
@media (prefers-color-scheme: dark) {
  [data-storybook-workbench][data-storybook-chrome-theme="system"] {
    --sb-bg: #0c0e13;
    --sb-surface: #141821;
    --sb-surface-muted: #1b212d;
    --sb-border: #262e3d;
    --sb-text: #f3f4f6;
    --sb-text-muted: #9aa4b5;
    --sb-accent: #60a5fa;
    --sb-accent-soft: rgba(96, 165, 250, 0.16);
    --sb-danger: #f87171;
    --sb-danger-soft: rgba(248, 113, 113, 0.14);
    --sb-event: #34d399;
    --sb-command: #a78bfa;
  }
}
[data-storybook-workbench] .sb-sidebar {
  width: 260px;
  min-width: 220px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--sb-surface);
  border-right: 1px solid var(--sb-border);
}
[data-storybook-workbench] .sb-sidebar-header {
  height: 44px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--sb-border);
  font-weight: 600;
}
[data-storybook-workbench] .sb-brand {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
[data-storybook-workbench] .sb-total-badge,
[data-storybook-workbench] .sb-count-badge {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--sb-surface-muted);
  color: var(--sb-text-muted);
}
[data-storybook-workbench] .sb-search-box {
  position: relative;
  padding: 8px 10px;
  border-bottom: 1px solid var(--sb-border);
}
[data-storybook-workbench] .sb-search-input {
  width: 100%;
  padding: 6px 26px 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--sb-border);
  background: var(--sb-bg);
  color: var(--sb-text);
  font: inherit;
  font-size: 12px;
}
[data-storybook-workbench] .sb-search-input:focus {
  outline: 2px solid var(--sb-accent);
  outline-offset: -1px;
}
[data-storybook-workbench] .sb-search-clear {
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  border: none;
  background: transparent;
  color: var(--sb-text-muted);
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
}
[data-storybook-workbench] .sb-tree {
  flex: 1;
  overflow-y: auto;
  padding: 6px 0 16px;
}
[data-storybook-workbench] .sb-tree-toggle,
[data-storybook-workbench] .sb-case-item,
[data-storybook-workbench] .sb-error-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: none;
  background: transparent;
  color: var(--sb-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
[data-storybook-workbench] .sb-tree-toggle:hover,
[data-storybook-workbench] .sb-case-item:hover,
[data-storybook-workbench] .sb-error-item:hover {
  background: var(--sb-surface-muted);
}
[data-storybook-workbench] .sb-folder-label {
  font-weight: 600;
  color: var(--sb-text-muted);
  text-transform: uppercase;
  font-size: 11px;
  letter-spacing: 0.04em;
}
[data-storybook-workbench] .sb-component-label {
  font-weight: 500;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
[data-storybook-workbench] .sb-chevron {
  width: 12px;
  font-size: 10px;
  color: var(--sb-text-muted);
  flex-shrink: 0;
}
[data-storybook-workbench] .sb-case-item-active {
  background: var(--sb-accent-soft);
  color: var(--sb-accent);
  font-weight: 500;
}
[data-storybook-workbench] .sb-case-dot {
  font-size: 10px;
  opacity: 0.6;
}
[data-storybook-workbench] .sb-error-item {
  color: var(--sb-danger);
}
[data-storybook-workbench] .sb-error-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: var(--sb-danger-soft);
  font-weight: 700;
  font-size: 11px;
  flex-shrink: 0;
}
[data-storybook-workbench] .sb-error-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
}
[data-storybook-workbench] .sb-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
}
[data-storybook-workbench] .sb-toolbar {
  height: 44px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: var(--sb-surface);
  border-bottom: 1px solid var(--sb-border);
  flex-shrink: 0;
}
[data-storybook-workbench] .sb-toolbar-left,
[data-storybook-workbench] .sb-toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
[data-storybook-workbench] .sb-breadcrumb {
  display: flex;
  align-items: center;
  gap: 5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
[data-storybook-workbench] .sb-crumb-sep {
  color: var(--sb-text-muted);
}
[data-storybook-workbench] .sb-tool-btn,
[data-storybook-workbench] .sb-tool-select,
[data-storybook-workbench] .sb-panel-action {
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid var(--sb-border);
  background: var(--sb-surface);
  color: var(--sb-text);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
[data-storybook-workbench] .sb-tool-btn:hover:not(:disabled),
[data-storybook-workbench] .sb-panel-action:hover:not(:disabled) {
  background: var(--sb-surface-muted);
}
[data-storybook-workbench] .sb-tool-btn:disabled,
[data-storybook-workbench] .sb-panel-action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
[data-storybook-workbench] .sb-exit-isolated {
  position: fixed;
  top: 10px;
  right: 10px;
  z-index: 50;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--sb-border);
  background: var(--sb-surface);
  color: var(--sb-text);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}
[data-storybook-workbench] .sb-workspace {
  flex: 1;
  min-height: 0;
  display: flex;
}
[data-storybook-workbench] .sb-stage-area {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  justify-content: center;
  align-items: stretch;
  padding: 12px;
  overflow: auto;
}
[data-storybook-workbench][data-storybook-isolated="true"] .sb-stage-area {
  padding: 0;
}
[data-storybook-workbench] .sb-stage-frame {
  max-width: 100%;
  height: 100%;
  background: var(--sb-surface);
  border: 1px solid var(--sb-border);
  border-radius: 8px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}
[data-storybook-workbench][data-storybook-isolated="true"] .sb-stage-frame {
  border: none;
  border-radius: 0;
  box-shadow: none;
}
[data-storybook-workbench] .sb-stage-iframe {
  width: 100%;
  height: 100%;
  border: none;
  display: block;
}
[data-storybook-workbench] .sb-inspector {
  width: 340px;
  min-width: 280px;
  flex-shrink: 0;
  background: var(--sb-surface);
  border-left: 1px solid var(--sb-border);
  display: flex;
  flex-direction: column;
  min-height: 0;
}
[data-storybook-workbench] .sb-tabs-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
[data-storybook-workbench] .sb-tabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  height: 40px;
  border-bottom: 1px solid var(--sb-border);
  flex-shrink: 0;
}
[data-storybook-workbench] .sb-tabs-list {
  display: flex;
  align-items: center;
  gap: 4px;
}
[data-storybook-workbench] .sb-tab {
  height: 30px;
  padding: 0 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--sb-text-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
[data-storybook-workbench] .sb-tab[data-active] {
  background: var(--sb-accent-soft);
  color: var(--sb-accent);
}
[data-storybook-workbench] .sb-tab-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
}
[data-storybook-workbench] .sb-controls-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
[data-storybook-workbench] .sb-control-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
[data-storybook-workbench] .sb-control-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
[data-storybook-workbench] .sb-control-label {
  font-weight: 500;
  font-size: 12px;
}
[data-storybook-workbench] .sb-control-desc {
  margin: 0;
  font-size: 11px;
  color: var(--sb-text-muted);
}
[data-storybook-workbench] .sb-input,
[data-storybook-workbench] .sb-select,
[data-storybook-workbench] .sb-textarea {
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--sb-border);
  background: var(--sb-bg);
  color: var(--sb-text);
  font: inherit;
  font-size: 12px;
}
[data-storybook-workbench] .sb-textarea {
  font-family: var(--sb-mono);
  resize: vertical;
}
[data-storybook-workbench] .sb-control-struct {
  margin: 0;
  padding: 10px;
  border: 1px solid var(--sb-border);
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
[data-storybook-workbench] .sb-control-struct-legend {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
  font-weight: 600;
  font-size: 12px;
}
[data-storybook-workbench] .sb-control-struct-fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
[data-storybook-workbench] .sb-control-absent {
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--sb-surface-muted);
  color: var(--sb-text-muted);
  font-family: var(--sb-mono);
  font-size: 11px;
}
[data-storybook-workbench] .sb-switch-row,
[data-storybook-workbench] .sb-presence-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
[data-storybook-workbench] .sb-switch {
  width: 34px;
  height: 20px;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid var(--sb-border);
  background: var(--sb-surface-muted);
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  transition: background-color 120ms ease;
}
[data-storybook-workbench] .sb-switch-sm {
  width: 28px;
  height: 16px;
}
[data-storybook-workbench] .sb-switch[data-checked] {
  background: var(--sb-accent);
  border-color: var(--sb-accent);
  justify-content: flex-end;
}
[data-storybook-workbench] .sb-switch-thumb {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}
[data-storybook-workbench] .sb-switch-sm .sb-switch-thumb {
  width: 10px;
  height: 10px;
}
[data-storybook-workbench] .sb-switch-value,
[data-storybook-workbench] .sb-presence-label {
  font-size: 11px;
  font-family: var(--sb-mono);
  color: var(--sb-text-muted);
}
[data-storybook-workbench] .sb-control-error,
[data-storybook-workbench] .sb-root-error {
  margin: 0 0 8px;
  padding: 8px;
  border-radius: 6px;
  border: 1px solid var(--sb-danger);
  background: var(--sb-danger-soft);
  color: var(--sb-danger);
  font-size: 12px;
}
[data-storybook-workbench] .sb-activity-section {
  margin-bottom: 14px;
}
[data-storybook-workbench] .sb-section-heading {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sb-text-muted);
  margin-bottom: 6px;
}
[data-storybook-workbench] .sb-code-block {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--sb-bg);
  border: 1px solid var(--sb-border);
  font-family: var(--sb-mono);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-x: auto;
}
[data-storybook-workbench] .sb-activity-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
[data-storybook-workbench] .sb-activity-item {
  border: 1px solid var(--sb-border);
  border-radius: 6px;
  padding: 8px;
  background: var(--sb-bg);
}
[data-storybook-workbench] .sb-activity-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 11px;
}
[data-storybook-workbench] .sb-activity-kind {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--sb-surface-muted);
  font-family: var(--sb-mono);
  font-weight: 600;
}
[data-storybook-workbench] .sb-activity-event .sb-activity-kind {
  color: var(--sb-event);
}
[data-storybook-workbench] .sb-activity-command-started .sb-activity-kind,
[data-storybook-workbench] .sb-activity-command-ended .sb-activity-kind,
[data-storybook-workbench] .sb-activity-command-interrupted .sb-activity-kind {
  color: var(--sb-command);
}
[data-storybook-workbench] .sb-activity-failed .sb-activity-kind,
[data-storybook-workbench] .sb-activity-layer-failed .sb-activity-kind {
  color: var(--sb-danger);
}
[data-storybook-workbench] .sb-activity-label {
  font-weight: 500;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
[data-storybook-workbench] .sb-activity-component {
  color: var(--sb-text-muted);
  font-family: var(--sb-mono);
}
[data-storybook-workbench] .sb-activity-detail {
  margin: 0;
  font-family: var(--sb-mono);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--sb-text-muted);
}
[data-storybook-workbench] .sb-empty-tree,
[data-storybook-workbench] .sb-empty-stage,
[data-storybook-workbench] .sb-panel-empty {
  padding: 16px 12px;
  color: var(--sb-text-muted);
  font-size: 12px;
}
[data-storybook-workbench] .sb-module-error {
  width: 100%;
  max-width: 760px;
  align-self: flex-start;
  padding: 16px;
  border-radius: 8px;
  border: 1px solid var(--sb-danger);
  background: var(--sb-surface);
}
[data-storybook-workbench] .sb-module-error-title {
  margin: 0 0 10px;
  font-size: 14px;
  color: var(--sb-danger);
}
[data-storybook-workbench] .sb-sr-only {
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
