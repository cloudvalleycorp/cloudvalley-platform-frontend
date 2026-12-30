// El día se lee en hora local (como AccessManagementTab): con el día UTC el vencimiento se corría un día.
function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
