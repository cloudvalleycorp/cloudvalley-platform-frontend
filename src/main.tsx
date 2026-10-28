import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import "./index.css";
import { lazy, Suspense } from "react";
import { LoadingState } from "@/components/LoadingState";

const Redesign = lazy(() => import("./redesign/FounderRedesign"));
const App = lazy(() => import("./App.tsx"));
const isRedesign = /^\/redesign(?:\/|$)/.test(window.location.pathname);

createRoot(document.getElementById("root")!).render(
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
    <Suspense fallback={<LoadingState variant="fullScreen" label="Cargando CloudValley…" />}>
      {isRedesign ? <Redesign /> : <App />}
    </Suspense>
  </ThemeProvider>,
);
