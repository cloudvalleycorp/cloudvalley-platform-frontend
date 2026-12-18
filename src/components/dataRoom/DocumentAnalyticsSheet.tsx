import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { BarChart3 } from "lucide-react";
import { Card, CardMessage, CardRow, CardRows, StatTile } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { LIST_DOCUMENT_ANALYTICS_URL, type DocumentAnalytics } from "@/lib/dataRoom";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string | null;
  documentId: string | null;
};

// Calco de ReportAnalyticsSheet.tsx, sin tile de tiempo activo (el tracking
// de documentos v1 no manda active_seconds/scroll_pct — ver
// useDocumentViewTracking.ts y el plan).
export function DocumentAnalyticsSheet({ open, onOpenChange, companyId, documentId }: Props) {
  const [data, setData] = useState<DocumentAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || !documentId || !companyId) return;
    setLoading(true);
    setData(null);
    setFailed(false);
    const params = new URLSearchParams({ company_id: companyId, document_id: documentId });
    fetch(`${LIST_DOCUMENT_ANALYTICS_URL}?${params.toString()}`, { credentials: "include" })
      .then((res) => {
        if (!res.ok) throw new Error("analytics");
        return res.json();
      })
      .then((d) => setData(d))
      .catch(() => {
        setData(null);
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, [open, documentId, companyId]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn(styles.panel, "shadow-none")}>
        <SheetHeader className="pr-8 text-left">
          <SheetTitle>Actividad de este documento</SheetTitle>
          <SheetDescription>Quién lo abrió y quién lo descargó.</SheetDescription>
        </SheetHeader>
        <div className={styles.panelBody}>
          {loading ? (
            <LoadingState />
          ) : failed ? (
            <CardMessage tone="error">No pudimos cargar la actividad de este documento. Cierra este panel y ábrelo de nuevo en unos segundos.</CardMessage>
          ) : !data || (data.by_fund.length === 0 && data.by_person.length === 0) ? (
            <EmptyState icon={BarChart3} title="Todavía no lo abrió nadie." description="Aquí vas a ver quién abre y quién descarga este documento, para saber si tu fondo ya lo revisó. Se llena cuando un fondo conectado lo abra." />
          ) : (
            <>
              <div className={styles.stats}>
                <StatTile label="Aperturas totales" value={String(data.total_opens)} />
                <StatTile label="Descargas totales" value={String(data.total_downloads)} />
              </div>

              {data.by_person.length > 0 && (
                <Card title="Por persona" titleAs="h3">
                  <CardRows>
                    {data.by_person.map((p) => (
                      <CardRow key={p.viewer_user_id}>
                        <span className={styles.text}>
                          <span className={styles.name}>{p.viewer_name}</span>
                          <span className={styles.meta}>
                            {p.opens} apertura{p.opens === 1 ? "" : "s"} · {p.downloads} descarga{p.downloads === 1 ? "" : "s"}
                          </span>
                        </span>
                      </CardRow>
                    ))}
                  </CardRows>
                </Card>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
