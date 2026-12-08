import { Case } from "effect/ui/testing";

import { Counter, CounterMessage } from "./Counter.ts";

export const CounterCases = Case.make(Counter, {
  zero: {
    props: { label: "Clicks", initial: 0, step: 1 },
  },
  stepped: {
    props: { label: "Score", initial: 10, step: 5 },
    messages: [CounterMessage.ClickedIncrement()],
  },
});
