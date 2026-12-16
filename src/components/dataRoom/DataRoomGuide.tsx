import { useMemo } from "react";
import { CheckCircle2, Upload } from "lucide-react";
import { Badge, Button, Card } from "@/components/ds";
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
  const criticalDone = CATALOG_DOCUMENTS.filter((d) => d.criticality === "critical" && covered.has(d.key)).length;
  const pendingByCategory = CATALOG_CATEGORIES.map((c) => ({
    category: c,
    items: CATALOG_DOCUMENTS.filter((d) => d.category === c.key && !covered.has(d.key)),
  })).filter((g) => g.items.length > 0);

  return (
    <section aria-labelledby="guia-data-room" className="mb-6">
      <Card className={styles.listCard}>
        <div className={styles.row}>
          <span className={styles.text}>
            <h2 id="guia-data-room" className={styles.name}>
              Documentos que te va a pedir un fondo
            </h2>
            <span className={styles.meta} aria-live="polite">
              {criticalDone} de {CRITICAL_TOTAL} críticos subidos
            </span>
          </span>
        </div>
        {pendingByCategory.length === 0 ? (
          <div className={styles.row}>
            <p className={styles.help}>
              <CheckCircle2 className={styles.icon} aria-hidden="true" /> Ya subiste todos los documentos de la guía.
            </p>
          </div>
        ) : (
          pendingByCategory.map(({ category, items }) => (
            <div key={category.key} className={styles.group}>
              <h3 className={styles.groupName}>{category.name}</h3>
              {items.map((item) => (
                <div key={item.key} className={styles.row}>
                  <span className={styles.text}>
                    <span className={styles.name}>
                      {item.name}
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
                </div>
              ))}
            </div>
          ))
        )}
      </Card>
    </section>
  );
}
