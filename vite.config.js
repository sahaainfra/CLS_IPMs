import { defineConfig } from "vite";
import { loadConfig } from "./src/server/platform/config/index.js";
// Fontkit 1.1 ships a single prebundled ES module. Split its buffer and
// stream dependencies from the font engine so each lazy PDF chunk fits 500 kB.
function fontkitChunks() {
  const streams = "virtual:fontkit-streams";
  const bindings =
    "buffer_1,restructure,commonjsGlobal,utils_2,utils_1,lib,createCommonjsModule,pako,nextTick";
  let source;
  return {
    name: "report-fontkit-chunks",
    enforce: "pre",
    resolveId(id) {
      if (id === streams) return "\0" + streams;
    },
    load(id) {
      if (id === "\0" + streams) return source;
    },
    transform(code, id) {
      if (!id.endsWith("/@pdf-lib/fontkit/dist/fontkit.es.js")) return;
      const split = code.indexOf("var formats = [];");
      if (split < 0)
        this.error("Review the fontkit module boundary after upgrading");
      source = code.slice(0, split) + "\nexport {" + bindings + "};";
      return (
        "import {" +
        bindings +
        '} from "' +
        streams +
        '";\n' +
        code.slice(split)
      );
    },
  };
}
export default defineConfig(({ command }) => {
  if (command !== "serve")
    return {
      plugins: [
        fontkitChunks(),
        {
          name: "wording-only",
          enforce: "pre",
          transform(code, id) {
            if (!id.endsWith("/shared/words/terms.json")) return;
            // Source notes and reviewer metadata are only used by the server.
            return JSON.stringify(JSON.parse(code).map(({ id, te, hi, te_short, hi_short }) =>
              ({ id, te, hi, te_short, hi_short })));
          },
        },
      ],
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                { name: "glossary", test: /shared\/words\/terms\.json/ },
                { name: "word-keys", test: /shared\/words\/text\//, maxSize: 350000 },
                { name: "workdesk", test: /client\/platform\/workdesk\// },
                { name: "font-streams", test: /virtual:fontkit-streams/ },
                {
                  name: "react",
                  test: /node_modules\/(react|react-dom|scheduler)\//,
                },
                { name: "icons", test: /node_modules\/lucide-react\// },
                { name: "scanner", test: /node_modules\/@zxing\// },
              ],
            },
          },
        },
      },
    };
  const config = loadConfig();
  return {
    server: {
      proxy: { "/api": "http://127.0.0.1:" + config.port },
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/data/**",
          "**/*.sqlite*",
          "**/*.db*",
          "**/src/server/**",
        ],
      },
    },
  };
});
