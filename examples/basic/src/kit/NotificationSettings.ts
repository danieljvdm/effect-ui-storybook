import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Switch, Tabs } from "effect/ui/kit";

const NotificationMessage = UiSchema.TaggedEnum({
  SelectedChannel: { channel: Schema.String },
  ToggledEmail: { checked: Schema.Boolean },
  ToggledPush: { checked: Schema.Boolean },
});

const NotificationEvents = UiSchema.TaggedEnum({
  UpdatedPreference: { channel: Schema.String, enabled: Schema.Boolean },
});

export const NotificationSettings = Html.component({
  name: "NotificationSettings",
  props: Schema.Struct({
    heading: Schema.String,
    defaultEmail: Schema.Boolean,
    defaultPush: Schema.Boolean,
  }),
  model: Schema.Struct({
    tab: Schema.String,
    email: Schema.Boolean,
    push: Schema.Boolean,
  }),
  message: NotificationMessage,
  events: NotificationEvents,
}).make({
  init: ($) => ({
    tab: "channels",
    email: $.props.defaultEmail,
    push: $.props.defaultPush,
  }),
  update: {
    SelectedChannel: ($, { channel }) => $.evolve({ tab: channel }),
    ToggledEmail: ($, { checked }) =>
      $.evolve({ email: checked }).emit(
        NotificationEvents.UpdatedPreference({ channel: "email", enabled: checked }),
      ),
    ToggledPush: ($, { checked }) =>
      $.evolve({ push: checked }).emit(
        NotificationEvents.UpdatedPreference({ channel: "push", enabled: checked }),
      ),
  },
  view: (h, model) =>
    h.div.class("demo-card").children(
      h.strong.children(h.props.heading),
      Tabs(h, {
        props: {
          value: model.tab,
          tabs: [{ value: "channels" }, { value: "summary" }],
        },
        onEmit: {
          Selected: ({ value }) => NotificationMessage.SelectedChannel({ channel: value }),
        },
        view: (tabs) =>
          tabs.root(h.div).children(
            tabs.list(h.div.class("demo-tabs-list")).children(
              tabs
                .tab({
                  element: h.button.attr("type", "button").class("demo-tab"),
                  value: "channels",
                })
                .children("Channels"),
              tabs
                .tab({
                  element: h.button.attr("type", "button").class("demo-tab"),
                  value: "summary",
                })
                .children("Summary"),
            ),
            tabs.panel({ element: h.div, value: "channels" })?.children(
              Switch(h, {
                props: { checked: model.email, name: "email-alerts" },
                onToggle: ({ checked }) => NotificationMessage.ToggledEmail({ checked }),
                view: (parts) =>
                  h.label
                    .class("demo-switch-row")
                    .children(
                      h.span.children("Email alerts"),
                      parts
                        .root(h.button.attr("type", "button").class("demo-switch"))
                        .children(parts.thumb(h.span.class("demo-switch-thumb"))),
                    ),
              }),
              Switch(h, {
                props: { checked: model.push, name: "push-alerts" },
                onToggle: ({ checked }) => NotificationMessage.ToggledPush({ checked }),
                view: (parts) =>
                  h.label
                    .class("demo-switch-row")
                    .children(
                      h.span.children("Push notifications"),
                      parts
                        .root(h.button.attr("type", "button").class("demo-switch"))
                        .children(parts.thumb(h.span.class("demo-switch-thumb"))),
                    ),
              }),
            ),
            tabs
              .panel({ element: h.div, value: "summary" })
              ?.children(
                h.p
                  .class("demo-badge-meta")
                  .children(
                    `Email: ${model.email ? "on" : "off"} • Push: ${model.push ? "on" : "off"}`,
                  ),
              ),
          ),
      }),
    ),
});
