import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

export const CounterMessage = UiSchema.TaggedEnum({
  ClickedIncrement: {},
  ClickedDecrement: {},
  ClickedReset: {},
});

export const CounterEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.Finite, delta: Schema.Finite },
  Reset: { value: Schema.Finite },
});

export const Counter = Html.component({
  name: "Counter",
  props: Schema.Struct({
    label: Schema.String,
    initial: Schema.Int,
    step: Schema.Int,
  }),
  model: Schema.Struct({
    count: Schema.Finite,
    interactions: Schema.Finite,
  }),
  message: CounterMessage,
  events: CounterEvents,
}).make({
  init: ($) => ({ count: $.props.initial, interactions: 0 }),
  update: {
    ClickedIncrement: ($) => {
      const next = $.model.count + $.props.step;

      return $.evolve({ count: next, interactions: $.model.interactions + 1 }).emit(
        CounterEvents.Changed({ value: next, delta: $.props.step }),
      );
    },
    ClickedDecrement: ($) => {
      const next = $.model.count - $.props.step;

      return $.evolve({ count: next, interactions: $.model.interactions + 1 }).emit(
        CounterEvents.Changed({ value: next, delta: -$.props.step }),
      );
    },
    ClickedReset: ($) =>
      $.evolve({ count: $.props.initial, interactions: $.model.interactions + 1 }).emit(
        CounterEvents.Reset({ value: $.props.initial }),
      ),
  },
  view: (h, model) =>
    h.div
      .class("demo-card")
      .children(
        h.strong.children(`${h.props.label}: ${model.count}`),
        h.div
          .class("demo-row")
          .children(
            h.button
              .attr("type", "button")
              .class("demo-btn")
              .on("click", CounterMessage.ClickedDecrement())
              .children(`-${h.props.step}`),
            h.button
              .attr("type", "button")
              .class("demo-btn demo-btn-primary")
              .on("click", CounterMessage.ClickedIncrement())
              .children(`+${h.props.step}`),
            h.button
              .attr("type", "button")
              .class("demo-btn")
              .on("click", CounterMessage.ClickedReset())
              .children("Reset"),
          ),
        h.span.class("demo-badge-meta").children(`Interactions: ${model.interactions}`),
      ),
});
