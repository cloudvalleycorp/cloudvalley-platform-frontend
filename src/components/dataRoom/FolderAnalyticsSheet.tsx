import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { EmptyState } from "@/components/EmptyState";
import { BarChart3 } from "lucide-react";
import { Card, CardRow, CardRows, StatTile } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { useFolderAnalytics } from "@/hooks/useFolderAnalytics";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string | null;
  folderName: string;
  documentIds: string[];
};

/** Igual que DocumentAnalyticsSheet, pero sumando todos los documentos de una carpeta (y sus subcarpetas) — ver useFolderAnalytics.ts. */
export function FolderAnalyticsSheet({ open, onOpenChange, companyId, folderName, documentIds }: Props) {
  const { data, loading, isError, errorStatus, retry } = useFolderAnalytics(companyId, documentIds, open);
  useUnauthorizedRedirect(errorStatus);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn(styles.panel, "shadow-none")}>
        <SheetHeader className="text-left">
          <SheetTitle>Actividad de "{folderName}"</SheetTitle>
          <SheetDescription>Suma de todos los documentos de esta carpeta, incluidas sus subcarpetas.</SheetDescription>
        </SheetHeader>
        <div className={styles.panelBody}>
          {loading ? (
            <LoadingState />
          ) : isError ? (
            errorStatus === 401 ? null : <LoadError what="la actividad de esta carpeta" status={errorStatus} onRetry={retry} bordered={false} />
          ) : !data || (data.by_fund.length === 0 && data.by_person.length === 0) ? (
            <EmptyState icon={BarChart3} title="Todavía no abrieron nada aquí." description="Aquí vas a ver quién abre y quién descarga los documentos de esta carpeta, para saber si tu fondo ya los revisó. Se llena cuando un fondo conectado abra alguno." />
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
