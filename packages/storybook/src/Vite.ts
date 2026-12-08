export interface Options {
  /** Glob pattern(s) matching `*.cases.ts` / `*.stories.ts` modules, e.g. `"/src/**\/*.cases.ts"`. */
  readonly cases: string | ReadonlyArray<string>;
  /** Optional consumer CSS file(s) or setup module(s) loaded inside the stage iframe. */
  readonly setup?: string | ReadonlyArray<string> | undefined;
  /** Route path where Storybook is served. Defaults to `"/__storybook"`. Use `"/"` for standalone dev + build. */
  readonly path?: string | undefined;
  /** Workbench title and HTML `<title>`. Defaults to `"Effect UI Storybook"`. */
  readonly title?: string | undefined;
}

interface IncomingRequest {
  readonly url?: string | undefined;
  readonly originalUrl?: string | undefined;
  readonly method?: string | undefined;
}

interface ServerResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(body?: string): unknown;
}

interface DevServer {
  readonly config: {
    readonly base: string;
  };
  readonly middlewares: {
    use(
      handler: (
        request: IncomingRequest,
        response: ServerResponse,
        next: (error?: unknown) => void,
      ) => void,
    ): unknown;
  };
  transformIndexHtml(url: string, html: string): Promise<string>;
}

/**
 * The subset of a Vite plugin that `plugin` returns. Assignable to Vite's
 * `Plugin` without importing `vite`.
 */
export interface Plugin {
  readonly name: string;
  resolveId(source: string): string | undefined;
  load(id: string): string | undefined;
  configureServer(server: DevServer): void;
  readonly transformIndexHtml?:
    | {
        readonly order: "pre";
        handler(html: string): string;
      }
    | undefined;
}

const VIRTUAL_ENTRY_ID = "virtual:effect-ui-storybook/entry";
const RESOLVED_ENTRY_ID = "\0virtual:effect-ui-storybook/entry";
const ENTRY_SCRIPT_PATH = "/__effect-ui-storybook/entry.js";

const normalizePath = (raw: string | undefined): string => {
  if (raw === undefined || raw.trim().length === 0) return "/__storybook";

  const trimmed = raw.trim();
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;

  if (withLeading === "/") return "/";

  return withLeading.replace(/\/+$/, "");
};

const normalizeGlob = (pattern: string): string => {
  const negated = pattern.startsWith("!");
  const body = negated ? pattern.slice(1) : pattern;

  const normalized = body.startsWith("./")
    ? `/${body.slice(2)}`
    : body.startsWith("/")
      ? body
      : `/${body}`;

  return negated ? `!${normalized}` : normalized;
};

const isCssSpecifier = (specifier: string): boolean => {
  const withoutQuery = specifier.split("?")[0] ?? specifier;

  return /\.(?:css|scss|sass|less|styl)$/i.test(withoutQuery);
};

const toInlineCssSpecifier = (specifier: string): string => {
  if (/[?&]inline(?:&|$)/.test(specifier)) return specifier;

  return specifier.includes("?") ? `${specifier}&inline` : `${specifier}?inline`;
};

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const stripBase = (pathname: string, base: string): string | undefined => {
  const cleanBase = base.endsWith("/") ? base : `${base}/`;

  if (cleanBase === "/") return pathname;

  const baseWithoutSlash = cleanBase.slice(0, -1);

  if (pathname === baseWithoutSlash) return "/";

  if (pathname.startsWith(cleanBase)) {
    return `/${pathname.slice(cleanBase.length)}`;
  }

  return undefined;
};

const renderHtmlShell = (title: string, scriptSrc: string): string =>
  [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `    <title>${escapeHtml(title)}</title>`,
    "    <style>html, body { margin: 0; padding: 0; height: 100%; }</style>",
    "  </head>",
    "  <body>",
    '    <div id="effect-ui-storybook-root"></div>',
    `    <script type="module" src="${scriptSrc}"></script>`,
    "  </body>",
    "</html>",
  ].join("\n");

const generateVirtualEntry = (options: {
  readonly globs: ReadonlyArray<string>;
  readonly setups: ReadonlyArray<string>;
  readonly title: string;
}): string => {
  const lines: Array<string> = [
    'import * as Effect from "effect/Effect";',
    'import * as Fiber from "effect/Fiber";',
    'import * as Layer from "effect/Layer";',
    'import { Storybook } from "effect-ui-storybook";',
  ];

  const cssVars: Array<string> = [];
  const moduleVars: Array<string> = [];

  options.setups.forEach((specifier, index) => {
    if (isCssSpecifier(specifier)) {
      const varName = `__storybookCss${index}`;

      lines.push(`import ${varName} from ${JSON.stringify(toInlineCssSpecifier(specifier))};`);
      cssVars.push(varName);
    } else {
      const varName = `__storybookSetup${index}`;

      lines.push(`import * as ${varName} from ${JSON.stringify(specifier)};`);
      moduleVars.push(varName);
    }
  });

  lines.push(`const __cases = import.meta.glob(${JSON.stringify(options.globs)});`);
  lines.push(`const __styles = [${cssVars.join(", ")}];`);
  lines.push("const __stylesheets = [];");
  lines.push("const __setupHooks = [];");
  lines.push("const __layers = [];");

  for (const modVar of moduleVars) {
    lines.push(
      `if (typeof ${modVar}.styles === "string") __styles.push(${modVar}.styles);`,
      `else if (Array.isArray(${modVar}.styles)) __styles.push(...${modVar}.styles);`,
      `if (typeof ${modVar}.stylesheets === "string") __stylesheets.push(${modVar}.stylesheets);`,
      `else if (Array.isArray(${modVar}.stylesheets)) __stylesheets.push(...${modVar}.stylesheets);`,
      `if (typeof ${modVar}.setup === "function") __setupHooks.push(${modVar}.setup);`,
      `else if (typeof ${modVar}.default === "function") __setupHooks.push(${modVar}.default);`,
      `if (${modVar}.layer !== undefined && Layer.isLayer(${modVar}.layer)) __layers.push(${modVar}.layer);`,
    );
  }

  lines.push(
    "const __combinedSetup = __setupHooks.length === 0 ? undefined : (doc) =>",
    "  Effect.forEach(__setupHooks, (hook) => Effect.suspend(() => {",
    "    const result = hook(doc);",
    "    return Effect.isEffect(result) ? result : Effect.void;",
    "  }), { discard: true });",
    "const __combinedLayer = __layers.length === 0",
    "  ? undefined",
    "  : __layers.length === 1",
    "    ? __layers[0]",
    "    : Layer.mergeAll(...__layers);",
    'let __container = document.getElementById("effect-ui-storybook-root");',
    "if (__container === null) {",
    '  __container = document.createElement("div");',
    '  __container.id = "effect-ui-storybook-root";',
    "  document.body.append(__container);",
    "}",
    `const __fiber = Effect.runFork(Layer.launch(Storybook.layer(__cases, __container, {`,
    `  title: ${JSON.stringify(options.title)},`,
    "  styles: __styles,",
    "  stylesheets: __stylesheets,",
    "  setup: __combinedSetup,",
    "  layer: __combinedLayer,",
    "})));",
    "if (import.meta.hot) {",
    "  import.meta.hot.dispose(() => {",
    "    Effect.runFork(Fiber.interrupt(__fiber));",
    "  });",
    "}",
  );

  return lines.join("\n");
};

export const plugin = (options: Options): Plugin => {
  const mountPath = normalizePath(options.path);
  const title = options.title ?? "Effect UI Storybook";
  const globs = (Array.isArray(options.cases) ? options.cases : [options.cases]).map(normalizeGlob);

  const setups =
    options.setup === undefined
      ? []
      : Array.isArray(options.setup)
        ? [...options.setup]
        : [options.setup];

  return {
    name: "effect-ui-storybook",
    resolveId(source) {
      if (
        source === VIRTUAL_ENTRY_ID ||
        source === ENTRY_SCRIPT_PATH ||
        source.endsWith(ENTRY_SCRIPT_PATH)
      ) {
        return RESOLVED_ENTRY_ID;
      }

      return undefined;
    },
    load(id) {
      if (id === RESOLVED_ENTRY_ID) {
        return generateVirtualEntry({ globs, setups, title });
      }

      return undefined;
    },
    configureServer(server) {
      const base = server.config.base || "/";
      const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
      const scriptSrc = `${prefix}${ENTRY_SCRIPT_PATH}`;

      server.middlewares.use((request, response, next) => {
        const method = request.method ?? "GET";

        if (method !== "GET" && method !== "HEAD") {
          next();

          return;
        }

        const rawUrl = request.originalUrl ?? request.url ?? "/";
        const pathname = rawUrl.split("?")[0] ?? "/";
        const relative = stripBase(pathname, base);

        if (relative === undefined) {
          next();

          return;
        }

        const matches =
          mountPath === "/"
            ? relative === "/" || relative === "/index.html"
            : relative === mountPath || relative === `${mountPath}/`;

        if (!matches) {
          next();

          return;
        }

        const html = renderHtmlShell(title, scriptSrc);

        server
          .transformIndexHtml(rawUrl, html)
          .then((transformed) => {
            response.statusCode = 200;
            response.setHeader("Content-Type", "text/html; charset=utf-8");
            response.end(method === "HEAD" ? "" : transformed);
          })
          .catch((error) => {
            next(error);
          });
      });
    },
    transformIndexHtml:
      mountPath === "/"
        ? {
            order: "pre",
            handler(html) {
              if (html.includes(ENTRY_SCRIPT_PATH) || html.includes(VIRTUAL_ENTRY_ID)) {
                return html;
              }

              const injection = [
                '<div id="effect-ui-storybook-root"></div>',
                `<script type="module" src="${ENTRY_SCRIPT_PATH}"></script>`,
              ].join("\n");

              if (html.includes("</body>")) {
                return html.replace("</body>", `${injection}\n</body>`);
              }

              return `${html}\n${injection}`;
            },
          }
        : undefined,
  };
};
