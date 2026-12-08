import type { OxfmtConfig } from "oxfmt";
import type { OxlintConfig } from "oxlint";
import { defineConfig } from "vite-plus";

// Tool-owned paths that should not be linted or formatted. Skill copies remain
// tracked project inputs, while symlinked harness targets and generated Git
// hook internals may duplicate or contain third-party source.
const toolIgnorePatterns = [
  ".agents/**",
  ".claude/**",
  ".opencode/**",
  ".vite-hooks/_/**",
  "**/dist/**",
  "coverage/**",
];

const recommendedOxfmtConfig = {
  arrowParens: "always",
  endOfLine: "lf",
  ignorePatterns: [...toolIgnorePatterns, "bun.lock"],
  printWidth: 100,
  semi: true,
  singleQuote: false,
  sortImports: true,
  sortPackageJson: true,
  tabWidth: 2,
  trailingComma: "all",
  useTabs: false,
} satisfies OxfmtConfig;

const recommendedOxlintConfig = {
  ignorePatterns: toolIgnorePatterns,
  options: {
    typeAware: true,
  },
  jsPlugins: [
    { name: "stylistic", specifier: new URL("./oxlint/plugin-style.js", import.meta.url).pathname },
  ],
  plugins: ["import", "vitest"],
  rules: {
    eqeqeq: "error",
    "import/default": "off",
    "import/namespace": "off",
    "import/no-cycle": "error",
    "import/no-duplicates": ["error", { preferInline: true }],
    "import/no-self-import": "error",
    "stylistic/padding-line-between-statements": [
      "error",
      { blankLine: "always", prev: ["const", "let", "var", "multiline-export"], next: "*" },
      {
        blankLine: "always",
        prev: "*",
        next: ["multiline-const", "multiline-let", "multiline-var", "multiline-export"],
      },
      {
        blankLine: "any",
        prev: ["singleline-const", "singleline-let", "singleline-var"],
        next: ["singleline-const", "singleline-let", "singleline-var"],
      },
      { blankLine: "always", prev: "*", next: "return" },
    ],
    "typescript/consistent-type-imports": [
      "error",
      { fixStyle: "inline-type-imports", prefer: "type-imports" },
    ],
    "typescript/no-floating-promises": "off",
    "typescript/no-explicit-any": "error",
    "typescript/no-misused-spread": "off",
    "typescript/no-non-null-assertion": "error",
    "typescript/require-array-sort-compare": "off",
    "typescript/restrict-template-expressions": "off",
    "typescript/switch-exhaustiveness-check": "error",
    "unicorn/prefer-node-protocol": "error",
    "vitest/no-focused-tests": "error",
    "vitest/no-identical-title": "error",
    "vitest/no-standalone-expect": "off",
    "vitest/valid-expect": "error",
  },
  overrides: [
    {
      files: ["**/*.test.ts", "**/*.spec.ts"],
      rules: {
        "typescript/no-non-null-assertion": "off",
      },
    },
  ],
} satisfies OxlintConfig;

export default defineConfig({
  staged: {
    "*.{js,cjs,mjs,ts}": "vp check --fix",
  },
  fmt: {
    ...recommendedOxfmtConfig,
    overrides: [
      {
        files: ["README.md"],
        options: { embeddedLanguageFormatting: "off" },
      },
    ],
  },
  lint: {
    extends: [recommendedOxlintConfig],
    ignorePatterns: toolIgnorePatterns,
    options: {
      typeAware: true,
      // @effect/tsgo (effect-tsgo tsrs) owns TypeScript and Effect diagnostics.
      typeCheck: false,
    },
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "exports", specifier: "./oxlint/plugin-exports.ts" },
      { name: "effect", specifier: "./oxlint/plugin-effect.ts" },
    ],
    rules: {
      "import/no-duplicates": "warn",
      "typescript/consistent-type-imports": "warn",
      "typescript/no-non-null-assertion": "warn",
      "typescript/switch-exhaustiveness-check": "warn",
      "vitest/expect-expect": "warn",
      "vitest/no-conditional-expect": "warn",
      "vitest/require-to-throw-message": "warn",
      "vitest/valid-expect": "warn",
      "vitest/valid-title": "warn",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    overrides: [
      {
        files: ["packages/*/src/**/*.ts", "examples/*/src/**/*.ts", "scripts/*.ts"],
        rules: { "effect/no-native-error": "error", "effect/no-untyped-throw": "error" },
      },
      {
        files: ["packages/*/src/**/*.ts"],
        rules: {
          "exports/no-self-barrel-import": "error",
        },
      },
      {
        files: ["packages/*/src/internal/**/*.ts"],
        rules: { "exports/no-internal-barrel": "error" },
      },
      {
        files: ["packages/*/src/**/index.ts"],
        rules: {
          "exports/public-entrypoint": "error",
        },
      },
    ],
  },
  pack: {
    dts: true,
    format: ["esm"],
    sourcemap: true,
  },
  test: {
    cache: false,
    silent: "passed-only",
  },
  run: {
    cache: {
      scripts: true,
    },
    tasks: {
      "ci:format": {
        command: "vp fmt --check",
      },
    },
  },
});
