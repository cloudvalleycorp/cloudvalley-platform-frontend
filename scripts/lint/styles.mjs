// npm run lint:styles
// Tres comprobaciones sobre src/: stylelint (CSS), ESLint con el tema limitado a tokens (clases de Tailwind) y las mismas
// reglas del hook de Claude Code (scripts/lint/no-raw-colors.sh). Sale con 1 si hay violaciones y con 2 si algo no pudo correr.
//   --list   muestra cada violación con archivo y línea
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ESLint } from "eslint";
import stylelint from "stylelint";

const root = process.cwd();
const rel = (file) => file.replace(/\\/g, "/").replace(`${root.replace(/\\/g, "/")}/`, "");
const findings = []; // { tool, file, line, message }

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [rel(join(dir, entry.name))],
  );
const sources = walk("src").filter((f) => /\.(css|scss|ts|tsx|js|jsx|vue|svelte|html)$/.test(f));

async function runStylelint() {
  const result = await stylelint.lint({
    files: "src/**/*.{css,scss}",
    configFile: "stylelint.config.mjs",
    ignoreDisables: true,
  });
  if (result.results.some((r) => r.invalidOptionWarnings?.length)) throw new Error("stylelint: opciones de configuración inválidas");
  for (const file of result.results)
    for (const w of file.warnings) findings.push({ tool: "stylelint", file: rel(file.source), line: w.line, message: w.text });
}

async function runEslint() {
  const eslint = new ESLint({ overrideConfigFile: "eslint.styles.config.js" });
  for (const file of await eslint.lintFiles(["src"]))
    for (const m of file.messages) {
      if (m.fatal) throw new Error(`eslint no pudo revisar ${rel(file.filePath)}: ${m.message}`);
      if (!m.ruleId) continue; // aviso de que un comentario eslint-disable no tiene efecto
      findings.push({ tool: "tailwind", file: rel(file.filePath), line: m.line, message: m.message });
    }
}

function bashPath() {
  if (process.platform !== "win32") return "bash";
  // En Windows, "bash" a secas puede ser el de WSL: se usa el de Git.
  const candidates = [process.env.GIT_BASH, "C:/Program Files/Git/bin/bash.exe", "C:/Program Files (x86)/Git/bin/bash.exe"];
  const found = candidates.find((c) => c && existsSync(c));
  if (!found) throw new Error("No encontré Git Bash. Define GIT_BASH con la ruta a bash.exe.");
  return found;
}

function runRules() {
  const bash = bashPath();
  for (let i = 0; i < sources.length; i += 100) {
    const run = spawnSync(bash, ["scripts/lint/no-raw-colors.sh", "--files", ...sources.slice(i, i + 100).map((f) => `./${f}`)], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    if (run.error || ![0, 2].includes(run.status)) throw new Error(`reglas: ${run.error?.message ?? run.stderr}`);
    let matched = 0;
    for (const text of run.stderr.split("\n")) {
      const m = text.match(/^(?:\.\/)?(src\/.+?):(\d+): (.*)$/);
      if (!m) continue;
      matched++;
      findings.push({ tool: "reglas", file: m[1], line: Number(m[2]), message: m[3] });
    }
    if (run.status === 2 && matched === 0) throw new Error(`reglas: salida no reconocida: ${run.stderr.slice(0, 300)}`);
  }
}

const SECTIONS = [
  ["Dashboard", /^src\/(pages\/Dashboard|components\/dashboard\/)/],
  ["Roadmap", /^src\/(pages\/Roadmap|components\/roadmap\/|components\/ReadinessScore)/],
  ["Métricas y fuentes", /^src\/(pages\/(Metrics|Sources)|components\/(metrics|ingest|sources|financial)\/)/],
  ["Reporting", /^src\/(pages\/(Reporting|ReportEditor)|components\/reporting\/)/],
  ["Data room", /^src\/(pages\/DataRoom|components\/dataRoom\/)/],
  ["Fondo (inversor)", /^src\/(pages\/(Investor|FundMetricRequirements)|components\/investor\/)/],
  ["Admin", /^src\/(pages\/Admin|components\/admin\/)/],
  ["Conexiones", /^src\/(pages\/(Connections|Invitations|FundProfile)|components\/(connections|seats)\/)/],
  ["Acceso y alta", /^src\/(pages\/(Login|Register|Onboarding|FundInvitation|Index|NotFound)|components\/(onboarding|legal|brand)\/|components\/(NoMembershipScreen|NoOrganizationActions|CompleteProfileScreen|WrongRole|LoginRedirect|CaptchaChallenge|TurnstileWidget|BrandLoader|BrandMark))/],
  ["Cuenta y plan", /^src\/(pages\/(Settings|Account|Plan)|components\/(settings|profile|privacy|plan)\/|components\/(MyOrganization|OrganizationSection|ProfileSection|IntegrationsSection|TeamPermissionsPanel|PremiumLockedNotice))/],
  ["Asistente", /^src\/(components\/ai\/|components\/PlatformAgent)/],
  ["Componentes base (ui)", /^src\/components\/ui\//],
  ["Componentes compartidos", /^src\/components\//],
  ["Estilos globales", /\.s?css$/],
  ["Lógica y utilidades", /^src\//],
];
const sectionOf = (file) => SECTIONS.find(([, re]) => re.test(file))[0];

function report() {
  const tools = ["stylelint", "tailwind", "reglas"];
  const rows = new Map(SECTIONS.map(([name]) => [name, { files: new Set(), lines: new Set(), stylelint: 0, tailwind: 0, reglas: 0 }]));
  for (const f of findings) {
    const row = rows.get(sectionOf(f.file));
    row[f.tool]++;
    row.files.add(f.file);
    row.lines.add(`${f.file}:${f.line}`);
  }
  if (process.argv.includes("--list"))
    for (const f of [...findings].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line))
      console.log(`${f.file}:${f.line}: [${f.tool}] ${f.message}`);
  console.log(`\n| Sección | Archivos | Líneas | ${tools.join(" | ")} |\n|---|---|---|---|---|---|`);
  const total = { files: 0, lines: 0, stylelint: 0, tailwind: 0, reglas: 0 };
  for (const [name, row] of [...rows].sort((a, b) => b[1].lines.size - a[1].lines.size)) {
    if (!row.lines.size) continue;
    console.log(`| ${name} | ${row.files.size} | ${row.lines.size} | ${tools.map((t) => row[t]).join(" | ")} |`);
    total.files += row.files.size;
    total.lines += row.lines.size;
    for (const t of tools) total[t] += row[t];
  }
  console.log(`| Total | ${total.files} | ${total.lines} | ${tools.map((t) => total[t]).join(" | ")} |`);
}

try {
  await runStylelint();
  await runEslint();
  runRules();
} catch (error) {
  console.error(`lint:styles no pudo completarse: ${error.message}`);
  process.exit(2);
}
report();
if (findings.length) {
  console.error("\nUsá un token de src/styles/tokens.css (ver skill cloudvalley-brand). Si falta el token, detenete y proponelo.");
  process.exit(1);
}
console.log("\nSin violaciones de estilo.");
