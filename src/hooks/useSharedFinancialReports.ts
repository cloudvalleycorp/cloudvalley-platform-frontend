import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { NumberFormat } from "@/lib/companySettings";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import {
  LIST_SHARED_FINANCIAL_REPORTS_URL,
  GET_FINANCIAL_REPORT_URL,
  type SharedReportSummary,
  type ReportPeriod,
  type ReportSection,
  type ShareMode,
  type ValuesSnapshot,
} from "@/lib/financialReports";

// Configuración regional de la empresa que manda el servidor al fondo (el fondo no puede leer get-company-settings).
function regional(data: { number_format?: unknown; timezone?: unknown } | null | undefined): { numberFormat: NumberFormat | null; timezone: string | null } {
  const nf = data?.number_format;
  const tz = data?.timezone;
  return {
    numberFormat: nf === "es" || nf === "en" ? nf : null,
    timezone: typeof tz === "string" && tz ? tz : null,
  };
}

type ReportsResult = { reports: SharedReportSummary[]; forbidden: boolean; numberFormat: NumberFormat | null; timezone: string | null };

async function fetchSharedReports(companyId: string): Promise<ReportsResult> {
  const res = await fetch(`${LIST_SHARED_FINANCIAL_REPORTS_URL}?company_id=${encodeURIComponent(companyId)}`, {
    credentials: "include",
  });
  if (res.status === 403) return { reports: [], forbidden: true, numberFormat: null, timezone: null };
  assertOk(res);
  const data = await res.json();
  return { reports: Array.isArray(data?.reports) ? data.reports : [], forbidden: false, ...regional(data) };
}

type DetailResult = {
  sections: ReportSection[] | null;
  period: ReportPeriod;
  // Nombre y número de la versión que se está viendo (para el PDF).
  name: string | null;
  version: number | null;
  // D55: el modo sale del share, no de la presencia del snapshot. Sin modo (backend viejo) se lee como "live".
  mode: ShareMode;
  publishedAt: string | null;
  dataUpdatedAt: string | null;
  valuesSnapshot: ValuesSnapshot | null;
  // El reporte ya no se comparte (revocado) o no existe: se dice "Ya no está disponible", no un error técnico.
  unavailable: boolean;
  // 409 snapshot_missing: la startup está enviando una versión nueva.
  snapshotMissing: boolean;
  numberFormat: NumberFormat | null;
  timezone: string | null;
};

const EMPTY_DETAIL: DetailResult = {
  sections: null,
  period: null,
  name: null,
  version: null,
  mode: "live",
  publishedAt: null,
  dataUpdatedAt: null,
  valuesSnapshot: null,
  unavailable: false,
  snapshotMissing: false,
  numberFormat: null,
  timezone: null,
};

async function fetchReportDetail(reportId: string): Promise<DetailResult> {
  const res = await fetch(`${GET_FINANCIAL_REPORT_URL}?report_id=${encodeURIComponent(reportId)}`, {
    credentials: "include",
  });
  // La lista ya cargó bien: un 403 o 404 acá es que el share se revocó mientras el fondo lo tenía abierto.
  if (res.status === 403 || res.status === 404) return { ...EMPTY_DETAIL, unavailable: true };
  if (res.status === 409) {
    const body = await res.json().catch(() => null);
    if (body?.code === "snapshot_missing") return { ...EMPTY_DETAIL, snapshotMissing: true };
  }
  assertOk(res);
  const data = await res.json();
  return {
    sections: Array.isArray(data?.sections) ? data.sections : [],
    period: data?.period ?? null,
    name: typeof data?.name === "string" && data.name ? data.name : null,
    version: typeof data?.version === "number" ? data.version : null,
    mode: data?.mode === "fixed" ? "fixed" : "live",
    publishedAt: typeof data?.published_at === "string" ? data.published_at : null,
    dataUpdatedAt: typeof data?.data_updated_at === "string" ? data.data_updated_at : null,
    valuesSnapshot: data?.mode === "fixed" && data?.values_snapshot && typeof data.values_snapshot === "object" ? data.values_snapshot : null,
    unavailable: false,
    snapshotMissing: false,
    ...regional(data),
  };
}

/**
 * Fund-side: which report(s) a company shared with the caller's connection,
 * plus the structure (sections/blocks) of whichever one is selected. Values
 * for the metrics referenced inside are resolved separately via
 * useConnectedCompanyMetrics (list-financial-metrics/list-financial-records),
 * unchanged by report-sharing.
 */
export function useSharedFinancialReports(companyId: string | null) {
  const { data: reportsData, isLoading: loadingReports, error: reportsError, refetch: refetchReports } = useQuery({
    queryKey: ["shared-financial-reports", companyId],
    queryFn: () => fetchSharedReports(companyId!),
    enabled: !!companyId,
    retry: retryUnlessClientError,
  });
  const reports = reportsData?.reports ?? [];

  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Reset on company change, then auto-pick the first report once it loads
  // — but only while nothing is selected yet, so a background refetch (e.g.
  // window refocus) doesn't clobber the caller's manual pick from the
  // report dropdown.
  useEffect(() => {
    setSelectedId(null);
  }, [companyId]);

  useEffect(() => {
    if (!reportsData) return;
    if (selectedId === null) {
      setSelectedId(reportsData.reports[0]?.report_id ?? null);
    } else if (!reportsData.reports.some((r) => r.report_id === selectedId)) {
      // El Update elegido ya no se comparte (revocado con la pantalla abierta): se pasa a otro que siga disponible.
      setSelectedId(reportsData.reports[0]?.report_id ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportsData]);

  const { data: detailData, isLoading: loadingDetail, error: detailError, refetch: refetchDetail } = useQuery({
    queryKey: ["financial-report-detail", selectedId],
    queryFn: () => fetchReportDetail(selectedId!),
    enabled: !!selectedId,
    retry: retryUnlessClientError,
  });

  // El detalle dice que el Update ya no está: se vuelve a pedir la lista para reseleccionar sin dejar el selector en el revocado.
  const detailUnavailable = !!detailData?.unavailable;
  useEffect(() => {
    if (detailUnavailable && selectedId) void refetchReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailUnavailable, selectedId]);

  return {
    reports,
    loadingReports,
    selectedId,
    setSelectedId,
    sections: detailData?.sections ?? null,
    period: detailData?.period ?? null,
    name: detailData?.name ?? null,
    version: detailData?.version ?? null,
    mode: detailData?.mode ?? "live",
    publishedAt: detailData?.publishedAt ?? null,
    dataUpdatedAt: detailData?.dataUpdatedAt ?? null,
    valuesSnapshot: detailData?.valuesSnapshot ?? null,
    unavailable: detailData?.unavailable ?? false,
    snapshotMissing: detailData?.snapshotMissing ?? false,
    // Se leen del detalle y, si faltan, de la lista; null = formato por defecto y huso del navegador.
    numberFormat: detailData?.numberFormat ?? reportsData?.numberFormat ?? null,
    timezone: detailData?.timezone ?? reportsData?.timezone ?? null,
    loadingDetail,
    forbidden: reportsData?.forbidden ?? false,
    isError: !!reportsError || !!detailError,
    errorStatus: errorStatus(reportsError) ?? errorStatus(detailError),
    retry: () => {
      if (reportsError) refetchReports();
      if (detailError) refetchDetail();
    },
  };
}
