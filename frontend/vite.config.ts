/// <reference types="vitest/config" />
import { defineConfig, runnerImport, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { id } from "./src/i18n/messages.ts";

const alias = { "@": path.resolve(import.meta.dirname, "./src") };

function landing(): Plugin {
  const fonts = new Map<string, string>();
  const define: Record<string, string> = {};
  return {
    name: "aidss-landing",
    config(_, { command }) {
      if (command !== "build") return;
      for (const file of readdirSync("public/fonts").filter(f => f.endsWith(".woff2"))) {
        const digest = createHash("sha256").update(readFileSync(`public/fonts/${file}`)).digest("hex").slice(0, 12);
        fonts.set(`fonts/${file}`, `fonts/${file.replace(".woff2", `.${digest}.woff2`)}`);
      }
      const display = [...fonts.values()].filter(f => /^fonts\/(inter-latin|newsreader-display)/.test(f));
      define["import.meta.env.LANDING_FONTS"] = JSON.stringify(display.map(f => `/${f}`));
      return {
        define,
        experimental: {
          renderBuiltUrl(file) {
            const versioned = fonts.get(file);
            if (versioned) return `/${versioned}`;
          },
        },
      };
    },
    buildStart() {
      for (const [file, fileName] of fonts) {
        this.emitFile({ type: "asset", fileName, source: readFileSync(`public/${file}`) });
      }
    },
    async transformIndexHtml(html, { chunk }) {
      html = html.replaceAll("__LANDING_TITLE__", id["landing.meta.title"])
        .replaceAll("__LANDING_DESCRIPTION__", id["landing.meta.description"])
        .replaceAll("__APP_NAME__", id["app.shortName"]);
      if (!chunk) return html;

      const build = path.basename(chunk.fileName, ".js").replace(/^index-/, "");
      const { module } = await runnerImport<{ prerender: (build: string) => string }>(
        path.resolve("src/landing/prerender.tsx"), { configFile: false, resolve: { alias }, define },
      );
      // React puts the font and logo preloads before the rendered tree. Move them up into the head.
      const output = module.prerender(build);
      const links = output.match(/^(?:<link [^>]*>)+/)?.[0] ?? "";
      return html.replace('<meta charset="UTF-8" />', `$&${links}<meta name="build" content="${build}" />`)
        .replace('<div id="root"></div>', () => `<div id="root">${output.slice(links.length)}</div>`);
    },
  };
}

// Match nginx's same-origin /api routes so development uses the production paths.
export default defineConfig({
  plugins: [react(), tailwindcss(), landing()],
  resolve: {
    alias,
  },
  test: {
    environment: "jsdom",
    include: [
      "src/trader/**/*.test.{ts,tsx}",
      "src/components/**/*.test.{ts,tsx}",
      "src/pages/**/*.test.{ts,tsx}",
    ],
  },
  server: {
    port: 5173,
    proxy: {
      // The Trader is a separate service with its own API (ADR-001, ADR-028). Its
      // paths already start with /trader/v1, so nothing is rewritten.
      "/trader": {
        target: process.env.VITE_TRADER_TARGET ?? "http://127.0.0.1:8001",
        changeOrigin: true,
      },
      "/api": {
        target: process.env.VITE_API_TARGET ?? "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ""),
      },
    },
  },
  build: {
    outDir: "dist",
    // NOT the default "assets": the application has a client-side route at
    // /assets/:ticker, and nginx's rule for immutable bundle files was
    // matching it first and answering 404. Any refresh on an asset page died.
    // Renaming the build output removes the collision at its source rather
    // than papering over it with a regex that has to stay in sync with
    // whatever hash format Vite emits next.
    assetsDir: "static",
    // Charts and the query client are large and change rarely; splitting them
    // out keeps a routine deploy from invalidating them in every browser cache.
    rollupOptions: {
      output: {
        // Function form: Rollup dropped the object shorthand, and being
        // explicit about the match is clearer than a list of bare names anyway.
        manualChunks(id) {
          if (id.includes("lightweight-charts")) return "charts";
          if (/node_modules[\\/](react|react-dom|react-router|@tanstack)/.test(id)) {
            return "vendor";
          }
          return undefined;
        },
      },
    },
  },
});
