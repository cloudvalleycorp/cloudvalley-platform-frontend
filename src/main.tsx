import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import "./index.css";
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
