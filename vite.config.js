import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

function insightConfigDirectory() {
  const configsRoot = path.resolve("configs");
  return {
    name: "insight-config-directory",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        if (url.pathname === "/configs" || url.pathname === "/configs/") {
          try {
            const names = await readdir(configsRoot);
            const configs = names
              .filter((name) => /\.ya?ml$/i.test(name))
              .sort((a, b) => a.localeCompare(b))
              .map((name) => ({ name, type: "file" }));
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify(configs));
          } catch (error) {
            next(error);
          }
          return;
        }

        const match = url.pathname.match(/^\/configs\/([^/]+\.ya?ml)$/i);
        if (match) {
          try {
            const source = await readFile(path.join(configsRoot, match[1]), "utf8");
            response.setHeader("Content-Type", "text/yaml");
            response.end(source);
          } catch (error) {
            next(error);
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [vue(), insightConfigDirectory()],
  server: {
    port: 5173,
  },
});
