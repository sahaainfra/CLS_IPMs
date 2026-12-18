import { defineConfig } from "vite";
import { loadConfig } from "./src/server/platform/config/index.js";
export default defineConfig(({ command }) => {
  if (command !== "serve") return {};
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
