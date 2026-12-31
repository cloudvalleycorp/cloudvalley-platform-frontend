import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readFileSync } from "fs";
import { adminLeaks, readSource } from "./scripts/app-map/public-map.mjs";

// `import font from "...woff2?base64"` devuelve la cadena "data:font/woff2;base64,...". La usa el HTML del PDF del
// reporte (src/lib/reportPdf.ts), que el backend convierte sin descargar nada: las fuentes viajan dentro del HTML.
// `?inline` no sirve para esto: en vitest devuelve otra cosa y en el build depende de assetsInlineLimit.
// Lo registran vite.config.ts y vitest.config.ts para que la prueba y el build se comporten igual.
const BASE64_SUFFIX = "?base64";
const RESOLVED_TAG = "\0cv-font-base64:";
export function fontDataUri(): Plugin {
  return {
    name: "cv-font-data-uri",
    enforce: "pre",
    async resolveId(source, importer) {
      if (!source.endsWith(BASE64_SUFFIX)) return null;
      const bare = source.slice(0, -BASE64_SUFFIX.length);
      if (!bare.endsWith(".woff2")) throw new Error(`cv-font-data-uri: solo admite .woff2: ${source}`);
      const resolved = await this.resolve(bare, importer, { skipSelf: true });
      if (!resolved) throw new Error(`cv-font-data-uri: no encontré ${bare}`);
      return RESOLVED_TAG + resolved.id;
    },
    load(id) {
      if (!id.startsWith(RESOLVED_TAG)) return null;
      const file = id.slice(RESOLVED_TAG.length);
      this.addWatchFile(file);
      const dataUri = `data:font/woff2;base64,${readFileSync(file).toString("base64")}`;
      return `export default ${JSON.stringify(dataUri)};`;
    },
  };
}

// Preload solo de Inter 400 e Instrument Serif 400 cursiva (la de la cifra héroe, el título y el saludo), subconjunto latin. Se resuelve contra el
// bundle porque el nombre final lleva hash; en desarrollo no hace falta.
function preloadFonts(): Plugin {
  const wanted = [/^inter-latin-400-normal-.+\.woff2$/, /^instrument-serif-latin-400-italic-.+\.woff2$/];
  let base = "/";
  return {
    name: "cv-preload-fonts",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {});
        const found = wanted.map((re) => files.find((f) => re.test(f.split("/").pop() ?? "")));
        if (found.some((f) => !f)) throw new Error("cv-preload-fonts: no encontré los archivos de fuente a precargar");
        return found.map((file) => ({
          tag: "link",
          attrs: { rel: "preload", as: "font", type: "font/woff2", href: `${base}${file}`, crossorigin: "" },
          injectTo: "head" as const,
        }));
      },
    },
  };
}

// El build falla si el app-map.json que queda en dist lleva algo de admin (se sirve sin sesión).
export function appMapGuard(): Plugin {
  let dist = "";
  return {
    name: "cv-app-map-guard",
    apply: "build",
    configResolved(config) {
      dist = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const published = JSON.parse(readFileSync(path.join(dist, "app-map.json"), "utf-8"));
      const leaks = adminLeaks(published, readSource(__dirname, "admin"));
      if (leaks.length) throw new Error(`cv-app-map-guard: entradas de admin en dist/app-map.json: ${leaks.join(", ")}`);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), fontDataUri(), preloadFonts(), appMapGuard()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  build: {
    rollupOptions: {
      output: {
        // Split large, rarely-changing vendor code into its own long-cache
        // chunks instead of bundling it with app code (which changes on every
        // deploy and would otherwise invalidate the vendor bytes too).
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@radix-ui")) return "radix-vendor";
          if (id.includes("@tanstack")) return "query-vendor";
          if (/[\\/]react(-dom)?[\\/]|[\\/]react-router/.test(id)) return "react-vendor";
          // hot-formula-parser bundles formulajs (100+ Sheets/Excel
          // functions) — without its own chunk, Rollup's automatic
          // splitting was merging it into MetricInfoSheet's chunk, pushing
          // it past the 500kB warning even though most routes never touch
          // the formula engine.
          if (id.includes("hot-formula-parser") || id.includes("formulajs")) return "formula-vendor";
          return undefined;
        },
      },
    },
  },
}));
