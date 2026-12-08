import { Case } from "effect/ui/testing";

import { ProfileForm, ProfileFormMessage, SaveProfile } from "./ProfileForm.ts";

export const ProfileFormCases = Case.make(ProfileForm, {
  idle: {
    props: { initialName: "Ada Lovelace", placeholder: "Enter display name" },
    layer: SaveProfile.layerSucceed,
  },
  saving: {
    props: { initialName: "Ada Lovelace", placeholder: "Enter display name" },
    messages: [ProfileFormMessage.Submitted()],
    layer: SaveProfile.layerPending,
  },
  failed: {
    props: { initialName: "Ada Lovelace", placeholder: "Enter display name" },
    messages: [ProfileFormMessage.Submitted()],
    layer: SaveProfile.layerFail,
  },
});
