import * as StorybookVite from "effect-ui-storybook/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [
    StorybookVite.plugin({
      cases: "/src/**/*.cases.ts",
      setup: "/src/styles.css",
      path: "/",
      title: "Effect UI Basic Storybook",
    }),
  ],
});
