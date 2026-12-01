import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import "./index.css";
import "./styles/tokens.css";
import "./styles/touch.css";
import "./styles/layout.css";
// Fuentes self-hosted (font-display: swap). Inter 400/500/600 e Instrument Serif 400 recta y cursiva; nada más.
// El preload de Inter 400 e Instrument Serif 400 lo agrega vite.config.ts al build.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import { lazy, Suspense } from "react";
import { LoadingState } from "@/components/LoadingState";

const App = lazy(() => import("./App.tsx"));

createRoot(document.getElementById("root")!).render(
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
    <Suspense fallback={<LoadingState variant="fullScreen" label="Cargando CloudValley…" />}>
      <App />
    </Suspense>
  </ThemeProvider>,
);
