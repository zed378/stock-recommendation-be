/// <reference types="vitest/config" />
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build as viteBuild, defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

function readGitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const BUILD_COMMIT = readGitCommit();
const CANONICAL_HOME = "https://aidss.zedth.my.id/";

function prerenderLandingPlugin(): Plugin {
  let command: "serve" | "build" = "serve";
  let running = false;

  return {
    name: "aidss-prerender-landing",
    apply: "build",
    configResolved(config) {
      command = config.command;
    },
    async closeBundle() {
      if (command !== "build" || running) return;
      running = true;
      const rootDir = __dirname;
      const distDir = path.resolve(rootDir, "dist");
      const indexPath = path.join(distDir, "index.html");
      if (!fs.existsSync(indexPath)) return;

      const ssrOutDir = path.resolve(rootDir, "node_modules/.tmp/landing-ssr");
      fs.rmSync(ssrOutDir, { recursive: true, force: true });

      try {
        await viteBuild({
          configFile: false,
          root: rootDir,
          logLevel: "warn",
          resolve: {
            alias: { "@": path.resolve(rootDir, "./src") },
          },
          define: {
            __AIDSS_COMMIT__: JSON.stringify(BUILD_COMMIT),
          },
          plugins: [
            react(),
            {
              name: "ignore-css-in-ssr",
              enforce: "pre",
              resolveId(id) {
                if (id.endsWith(".css")) return "\0empty-css";
                return null;
              },
              load(id) {
                if (id === "\0empty-css") return "export default {};";
                return null;
              },
            },
          ],
          build: {
            ssr: path.resolve(rootDir, "src/landing/prerender.tsx"),
            outDir: ssrOutDir,
            emptyOutDir: true,
            rollupOptions: {
              output: {
                entryFileNames: "prerender.mjs",
              },
            },
          },
        });

        const ssrEntry = pathToFileURL(path.join(ssrOutDir, "prerender.mjs")).href;
        const mod = (await import(ssrEntry)) as { renderLandingHtml: () => string };
        const rendered = mod.renderLandingHtml();
        const template = fs.readFileSync(indexPath, "utf8");
        const withCanonical = template.replace(
          "</head>",
          `  <link rel="canonical" href="${CANONICAL_HOME}" />\n</head>`,
        );
        const landingHtml = withCanonical.replace(
          '<div id="root"></div>',
          `<div id="root">${rendered}</div>`,
        );
        if (landingHtml === withCanonical) {
          throw new Error('Could not find <div id="root"></div> in dist/index.html');
        }
        fs.writeFileSync(path.join(distDir, "landing.html"), landingHtml, "utf8");
      } finally {
        fs.rmSync(ssrOutDir, { recursive: true, force: true });
        running = false;
      }
    },
  };
}

// The dev server proxies /api to FastAPI so the browser sees one origin. That
// removes CORS from development entirely, and it means the production build -
// served as static files by the same FastAPI process - hits the same relative
// paths it did in development rather than a different absolute URL.
export default defineConfig({
  plugins: [react(), tailwindcss(), prerenderLandingPlugin()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  define: {
    __AIDSS_COMMIT__: JSON.stringify(BUILD_COMMIT),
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
