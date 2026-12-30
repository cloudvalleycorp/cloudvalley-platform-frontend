import { useEffect, useMemo } from "react";
import { toast } from "sonner";
import { useUrlState } from "@/hooks/useUrlState";
import { useSegments } from "@/hooks/useSegments";
import { useSessionExpiredRedirect } from "@/hooks/useSessionExpiredRedirect";

// Filtro de segmento compartido por Overview/Portfolio/Reporting/Data
// Room/Tasks (investor) — las 5 pantallas repetían la misma lógica de
// leer useSegments(), guardar el segmento elegido, y angostar su propio
// array de companies. selectedSegmentId es undefined = "Todos los
// segmentos", nunca un string vacío.
export function useSegmentFilter(companies: { id: string; name: string }[]) {
  const { segments, loading, isError: segmentsFailed, errorStatus: segmentsStatus, retry: retrySegments } = useSegments();
  useSessionExpiredRedirect(segmentsStatus);
  // El segmento elegido vive en la URL (?segment=<id>, replace por ser un filtro): se comparte y sobrevive a recargar.
  const [segmentParam, setSegmentParam] = useUrlState<string>("segment", "", { replace: true });
  const selectedSegmentId = segmentParam === "" ? undefined : segmentParam;
  const setSelectedSegmentId = (id: string | undefined) => setSegmentParam(id ?? "");
  // Regla 9: un segmento que ya no existe vuelve a "Todos" con un aviso.
  useEffect(() => {
    if (loading || !selectedSegmentId || segments.length === 0) return;
    if (!segments.some((s) => s.segment_id === selectedSegmentId)) {
      toast.info("No encontramos ese segmento. Mostramos todos los segmentos.");
      setSegmentParam("", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, segments, selectedSegmentId]);

  const selectedSegment = useMemo(
    () => segments.find((s) => s.segment_id === selectedSegmentId),
    [segments, selectedSegmentId]
  );

  const filteredCompanies = useMemo(
    () => (selectedSegment ? companies.filter((c) => selectedSegment.company_ids.includes(c.id)) : companies),
    [companies, selectedSegment]
  );

  return { segments, segmentsLoading: loading, segmentsFailed, retrySegments, selectedSegmentId, setSelectedSegmentId, filteredCompanies };
}
