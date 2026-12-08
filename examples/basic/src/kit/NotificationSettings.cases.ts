import { Case } from "effect/ui/testing";

import { NotificationSettings } from "./NotificationSettings.ts";

export const NotificationSettingsCases = Case.make(NotificationSettings, {
  defaults: {
    props: {
      heading: "Alert Preferences",
      defaultEmail: true,
      defaultPush: false,
    },
  },
  allEnabled: {
    props: {
      heading: "Alert Preferences",
      defaultEmail: true,
      defaultPush: true,
    },
  },
});
