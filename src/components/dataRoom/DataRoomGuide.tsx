import { useMemo } from "react";
import { CheckCircle2, Upload } from "lucide-react";
import { Badge, Button, Card, CardRow, CardRows } from "@/components/ds";
import styles from "@/components/dataRoom/dataRoom.module.css";
import {
  CATALOG_CATEGORIES,
  CATALOG_DOCUMENTS,
  CRITICAL_TOTAL,
  CRITICALITY_LABELS,
  coveredCatalogKeys,
  type CatalogDocument,
} from "@/lib/dataRoomCatalog";

type Props = {
  documents: ReadonlyArray<{ catalog_key?: string | null; status: string }>;
  /** false en solo lectura: la guía se ve, pero sin "Subir". */
  canUpload: boolean;
  onUpload: (item: CatalogDocument) => void;
};

// Guía del Data Room (ADR-0092): qué documentos pide un fondo y cuáles ya subiste. No crea nada hasta que subes uno.
// Los subidos se cuentan arriba y salen de la lista: lo que queda es lo que falta.
export function DataRoomGuide({ documents, canUpload, onUpload }: Props) {
  const covered = useMemo(() => coveredCatalogKeys(documents), [documents]);
  const hasUnlinkedUploads = documents.some((d) => d.status !== "missing" && !d.catalog_key);
  const criticalDone = CATALOG_DOCUMENTS.filter((d) => d.criticality === "critical" && covered.has(d.key)).length;
  const pendingByCategory = CATALOG_CATEGORIES.map((c) => ({
    category: c,
    items: CATALOG_DOCUMENTS.filter((d) => d.category === c.key && !covered.has(d.key)),
  })).filter((g) => g.items.length > 0);

  // Card con su título (h2) y filas del catálogo (CardRows/CardRow): el padding y los separadores los da el design system.
  return (
    <Card title="Documentos que te va a pedir un fondo" className={styles.guide}>
      <p className={styles.guideSummary} aria-live="polite">
        {criticalDone} de {CRITICAL_TOTAL} críticos subidos
      </p>
      {pendingByCategory.length > 0 && hasUnlinkedUploads && (
        // Lo subido antes de la guía no tiene clave de catálogo: la guía no lo reconoce y no debe empujar a duplicarlo.
        // Solo se dice si existe algo así (N3): con el Data Room vacío no hay nada que aclarar.
        <p className={styles.guideSummary}>Si ya subiste alguno con otro nombre, no hace falta volver a subirlo.</p>
      )}
      {pendingByCategory.length === 0 ? (
        <p className={styles.guideSummary}>
          <CheckCircle2 className={styles.icon} aria-hidden="true" /> Ya subiste todos los documentos de la guía.
        </p>
      ) : (
        pendingByCategory.map(({ category, items }) => (
          <div key={category.key}>
            <h3 className={styles.guideCategory}>{category.name}</h3>
            <CardRows>
              {items.map((item) => (
                <CardRow key={item.key}>
                  <span className={styles.text}>
                    <span className={styles.name}>
                      <span lang="en">{item.name}</span>
                      <Badge variant={item.criticality === "critical" ? "warning" : "neutral"}>{CRITICALITY_LABELS[item.criticality]}</Badge>
                    </span>
                    <span className={styles.meta}>{item.contains}</span>
                    {item.latam && <span className={styles.meta}>{item.latam}</span>}
                  </span>
                  {canUpload && (
                    <Button variant="secondary" size="sm" icon={<Upload aria-hidden="true" />} onClick={() => onUpload(item)} aria-label={`Subir ${item.name}`}>
                      Subir
                    </Button>
                  )}
                </CardRow>
              ))}
            </CardRows>
          </div>
        ))
      )}
    </Card>
  );
}
