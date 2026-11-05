import { useQuery } from "@tanstack/react-query";
import { LIST_ROADMAP_PILLARS_URL, type RoadmapPillar } from "@/lib/roadmap";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";

async function fetchPillars(): Promise<RoadmapPillar[]> {
  const res = await fetch(LIST_ROADMAP_PILLARS_URL, { credentials: "include" });
  assertOk(res); // un error del servidor no es "sin pilares"
  const data = await res.json();
  return Array.isArray(data?.pillars) ? (data.pillars as RoadmapPillar[]) : [];
}

/** Pilares del roadmap (cualquier rol autenticado). Misma clave de caché en todas las pantallas del fondo. */
export function useRoadmapPillars() {
  const { data: pillars = [], error, refetch } = useQuery({
    queryKey: ["roadmap-pillars"],
    queryFn: fetchPillars,
    retry: retryUnlessClientError,
  });
  return { pillars, isError: !!error, errorStatus: errorStatus(error), retry: () => refetch() };
}
