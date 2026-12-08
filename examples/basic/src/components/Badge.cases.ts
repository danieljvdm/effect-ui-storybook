import { Case } from "effect/ui/testing";

import { Badge } from "./Badge.ts";

export const BadgeCases = Case.make(Badge, {
  accent: {
    props: {
      label: "Effect UI",
      tone: "accent",
      size: "md",
      dot: true,
      subtitle: "Zero-dependency component workbench",
      count: 42,
      meta: { source: "storybook", verified: true },
      tags: ["effect", "ui"],
    },
  },
  warning: {
    props: {
      label: "Degraded",
      tone: "warning",
      size: "lg",
      dot: true,
      count: null,
      meta: { source: "monitor", verified: false },
    },
  },
  compact: {
    props: {
      label: "Draft",
      tone: "neutral",
      size: "sm",
      dot: false,
      count: 0,
      meta: { source: "local", verified: false },
    },
  },
});
