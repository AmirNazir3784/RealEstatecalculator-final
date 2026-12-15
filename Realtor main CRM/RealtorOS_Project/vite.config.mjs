import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".woff2": "font/woff2",
};

function devStaticFallback(appDir) {
  return {
    name: "realtor-crm-dev-static",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || "/").split("?")[0];
        if (!pathname || pathname === "/" || pathname === "/index.html") return next();
        // index.html links the stylesheet as ../app/assets/css/realtoros.css
        // (so the production build can bundle it). Browsers normalize that
        // to /app/assets/css/realtoros.css before requesting, so strip a
        // leading app/ (or ../) segment or the CSS request falls through
        // to the SPA HTML fallback and the dev login page renders unstyled.
        const rel = pathname
          .replace(/^\/+/, "")
          .replace(/^(\.\.\/)+/, "")
          .replace(/^app\//, "");
        const candidate = path.resolve(appDir, rel);
        if (!candidate.startsWith(appDir) || !fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
          return next();
        }
        const ext = path.extname(candidate).toLowerCase();
        res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
        fs.createReadStream(candidate).pipe(res);
      });
    },
  };
}

export default defineConfig(({ command }) => {
  const projectDir = path.resolve(".");
  const appDir = path.join(projectDir, "app");
  const outDir = path.resolve(projectDir, "../../deployment/dist-crm");

  return {
    root: path.join(projectDir, "src"),
    base: "./",
    publicDir: false,
    plugins: [preact(), ...(command === "serve" ? [devStaticFallback(appDir)] : [])],
    build: {
      outDir,
      emptyOutDir: true,
      minify: "esbuild",
      cssMinify: true,
      target: "es2020",
      sourcemap: false,
      chunkSizeWarningLimit: 650,
      rollupOptions: {
        input: path.join(projectDir, "src/index.html"),
        output: {
          entryFileNames: "assets/main-[hash].js",
          chunkFileNames: "assets/chunk-[name]-[hash].js",
          assetFileNames: (assetInfo) => {
            const names = assetInfo.names || (assetInfo.name ? [assetInfo.name] : []);
            if (names.some((n) => n.endsWith(".woff2"))) return "assets/fonts/[name][extname]";
            return "assets/[name]-[hash][extname]";
          },
        },
      },
    },
  };
});
