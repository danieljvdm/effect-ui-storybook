import * as Schema from "effect/Schema";

export const StoryId = Schema.NonEmptyString;
export type StoryId = typeof StoryId.Type;
