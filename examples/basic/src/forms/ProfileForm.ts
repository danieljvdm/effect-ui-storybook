import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

export const ProfileFormMessage = UiSchema.TaggedEnum({
  UpdatedName: { value: Schema.String },
  Submitted: {},
  SucceededSave: { savedName: Schema.String },
  FailedSave: { reason: Schema.String },
});

export const ProfileFormEvents = UiSchema.TaggedEnum({
  Saved: { name: Schema.String },
});

export class SaveProfile extends Command.Service<SaveProfile>()("example/SaveProfile", {
  args: { name: Schema.String },
  success: ProfileFormMessage,
}) {
  static readonly layerSucceed = this.toLayer(({ name }) =>
    Effect.succeed(ProfileFormMessage.SucceededSave({ savedName: name.trim() })),
  );

  static readonly layerPending = this.toLayer(() => Effect.never);

  static readonly layerFail = this.toLayer(() =>
    Effect.succeed(
      ProfileFormMessage.FailedSave({
        reason: "Network unavailable while saving profile.",
      }),
    ),
  );
}

export const ProfileForm = Html.component({
  name: "ProfileForm",
  props: Schema.Struct({
    initialName: Schema.String,
    placeholder: Schema.String,
  }),
  model: Schema.Struct({
    name: Schema.String,
    savedName: Schema.NullOr(Schema.String),
    error: Schema.NullOr(Schema.String),
  }),
  message: ProfileFormMessage,
  events: ProfileFormEvents,
}).make({
  init: ($) => ({
    name: $.props.initialName,
    savedName: null,
    error: null,
  }),
  update: {
    UpdatedName: ($, { value }) => $.evolve({ name: value, error: null }),
    Submitted: ($) => {
      const trimmed = $.model.name.trim();

      if (trimmed.length === 0) {
        return $.evolve({ error: "Display name is required." });
      }

      return $.evolve({ error: null }).run(SaveProfile.make({ name: trimmed }));
    },
    SucceededSave: ($, { savedName }) =>
      $.evolve({ savedName, error: null }).emit(ProfileFormEvents.Saved({ name: savedName })),
    FailedSave: ($, { reason }) => $.evolve({ error: reason }),
  },
  view: (h, model) => {
    const saving = h.isRunning(SaveProfile);

    return h.form
      .class("demo-card")
      .on("submit", ProfileFormMessage.Submitted())
      .children(
        h.label.children(
          h.div.class("demo-badge-meta").children("Display name"),
          h.input
            .class("demo-input")
            .attr("placeholder", h.props.placeholder)
            .value(model.name)
            .disabled(saving)
            .on("input", ({ value }) => ProfileFormMessage.UpdatedName({ value })),
        ),
        h.div.class("demo-row").children(
          h.button
            .attr("type", "submit")
            .class("demo-btn demo-btn-primary")
            .disabled(saving)
            .children(saving ? "Saving…" : "Save profile"),
        ),
        model.error !== null && h.p.class("demo-alert").attr("role", "alert").children(model.error),
        model.savedName !== null &&
          h.p.class("demo-status").attr("role", "status").children(`Saved "${model.savedName}"`),
      );
  },
});
