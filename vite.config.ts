import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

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

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), preloadFonts()],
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
          if (id.includes("@supabase")) return "supabase-vendor";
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
