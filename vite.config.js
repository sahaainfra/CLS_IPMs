import { defineConfig } from "vite";
import { loadConfig } from "./src/server/platform/config/index.js";
export default defineConfig(({ command }) => {
  if (command !== "serve")
    return {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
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
