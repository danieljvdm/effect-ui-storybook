import { Schema } from "effect";
import { Html } from "effect/ui/html";

export const BadgeTone = Schema.Literals(["neutral", "accent", "success", "warning", "danger"]);
export const BadgeSize = Schema.Literals(["sm", "md", "lg"]);

export const BadgeProps = Schema.Struct({
  label: Schema.String,
  tone: BadgeTone,
  size: BadgeSize,
  dot: Schema.Boolean,
  subtitle: Schema.optional(Schema.String),
  count: Schema.NullOr(Schema.Int),
  meta: Schema.Struct({
    source: Schema.String,
    verified: Schema.Boolean,
  }),
  tags: Schema.optional(Schema.Array(Schema.String)),
});

export const Badge = Html.component({
  name: "Badge",
  props: BadgeProps,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div
      .class("demo-card")
      .children(
        h.div
          .class("demo-row")
          .children(
            h.span
              .class(`demo-badge demo-badge-${h.props.tone} demo-badge-${h.props.size}`)
              .children(
                h.props.dot && h.span.class("demo-dot"),
                h.span.children(h.props.label),
                h.props.count !== null && h.span.children(`(${h.props.count})`),
              ),
          ),
        h.props.subtitle !== undefined && h.div.class("demo-badge-meta").children(h.props.subtitle),
        h.div
          .class("demo-badge-meta")
          .children(`Source: ${h.props.meta.source}${h.props.meta.verified ? " • Verified" : ""}`),
        h.props.tags !== undefined &&
          h.props.tags.length > 0 &&
          h.div
            .class("demo-row")
            .children(
              ...h.props.tags.map((tag, index) =>
                h.span
                  .key(`${tag}-${index}`)
                  .class("demo-badge demo-badge-neutral demo-badge-sm")
                  .children(`#${tag}`),
              ),
            ),
      ),
});
