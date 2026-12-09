import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import {
  CompanySettingsError,
  getCompanySettings,
  saveCompanySettings,
  type CompanySettings,
} from "@/lib/companySettings";

export const companySettingsKey = (companyId: string | null) => ["company-settings", companyId] as const;

type Patch = Partial<Pick<CompanySettings, "number_format" | "timezone" | "base_currency">>;

// Leer: cualquier miembro de la startup. Escribir: admin o dueño (el backend
// es la autoridad; canEdit solo decide si se ofrecen los controles).
export function useCompanySettings() {
  const { role, company_id, is_owner } = useAuth();
  const qc = useQueryClient();
  const enabled = !!company_id && (role === "user" || role === "admin");

  const query = useQuery({
    queryKey: companySettingsKey(company_id),
    queryFn: () => getCompanySettings(company_id as string),
    enabled,
    // Un reintento como máximo, solo si falló la red, el tiempo máximo o el servidor (nunca con 4xx):
    // con el tope de la lectura, el skeleton no pasa de ~17 s.
    retry: (failureCount, err) => {
      const status = err instanceof CompanySettingsError ? err.status : null;
      return failureCount < 1 && (status === null || status >= 500);
    },
  });

  const mutation = useMutation({
    mutationFn: (patch: Patch) => saveCompanySettings(company_id as string, patch),
    onSuccess: (saved) => qc.setQueryData(companySettingsKey(company_id), saved),
  });

  return {
    settings: query.data ?? null,
    isLoading: enabled && query.isLoading,
    error: (query.error as Error | null) ?? null,
    refetch: query.refetch,
    save: mutation.mutateAsync,
    isSaving: mutation.isPending,
    canEdit: role === "admin" || (role === "user" && is_owner),
  };
}
