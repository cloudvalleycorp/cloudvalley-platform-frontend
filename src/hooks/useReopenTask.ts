import { useState } from "react";
import { toast } from "sonner";
import { REOPEN_STARTUP_TASK_URL, buildReopenBody, handleTaskWriteError } from "@/lib/tasks";

// Reabrir una tarea cumplida: solo el fondo que la pidió (D84). El servidor decide el permiso;
// el éxito se informa recién con la respuesta. El caller refresca su lista tras un true.
export function useReopenTask() {
  const [reopening, setReopening] = useState(false);

  const reopenTask = async (companyId: string, startupTaskId: string): Promise<boolean> => {
    setReopening(true);
    try {
      const res = await fetch(REOPEN_STARTUP_TASK_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildReopenBody(companyId, startupTaskId)),
      });
      if (await handleTaskWriteError(res, { forbidden: "Solo un miembro del fondo que pidió la tarea puede reabrirla." })) return false;
      toast.success("Tarea reabierta. La startup la vuelve a ver como pendiente.");
      return true;
    } catch {
      toast.error("No pudimos reabrir la tarea. Revisa tu conexión y prueba de nuevo.");
      return false;
    } finally {
      setReopening(false);
    }
  };

  return { reopenTask, reopening };
}
