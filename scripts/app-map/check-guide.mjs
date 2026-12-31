// Primer paso de `npm run build`: la guía del Asistente (app-map/) tiene que coincidir con las pantallas.
// Corre solo src/lib/appMap.test.ts. Si falla, no hay build.
// Salida de urgencia: un mensaje de commit con [skip-guide] (Vercel lo entrega en VERCEL_GIT_COMMIT_MESSAGE).
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "../../..");

if ((process.env.VERCEL_GIT_COMMIT_MESSAGE ?? "").includes("[skip-guide]")) {
  console.warn(
    [
      "",
      "================================================================",
      "AVISO: [skip-guide] en el mensaje del commit.",
      "NO se comprobó la guía del Asistente. Puede quedar desactualizada.",
      "Actualízala y vuelve a publicar sin [skip-guide].",
      "================================================================",
      "",
    ].join("\n"),
  );
} else {
  const vitest = join(root, "node_modules", "vitest", "vitest.mjs");
  const run = spawnSync(process.execPath, [vitest, "run", "src/lib/appMap.test.ts"], { cwd: root, stdio: "inherit" });
  if (run.status !== 0) {
    console.error(
      "\nLa guía del Asistente no coincide con las pantallas: actualiza app-map/ y corre `npm run app-map`." +
        "\nSolo en una urgencia: [skip-guide] en el mensaje del commit.\n",
    );
    process.exit(run.status ?? 1);
  }
}
