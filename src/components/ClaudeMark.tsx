import claudeSpark from "@/assets/brand/claude-spark.svg";

// Marca oficial de Claude ("Claude Spark - Clay"), del kit de prensa de Anthropic (anthropic.com/press-kit).
// Es una marca ajena: se usa sin modificar (ni color ni proporción) y solo para nombrar la integración con Claude.
export function ClaudeMark() {
  return <img data-testid="claude-mark" src={claudeSpark} alt="" aria-hidden="true" className="size-4 shrink-0" />;
}
