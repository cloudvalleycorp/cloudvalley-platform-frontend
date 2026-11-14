import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { REQUEST_MAGIC_LINK_URL, useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/LoadingState";
import { EMAIL_FORMAT_MESSAGE, isValidEmailFormat } from "@/lib/email";
import { consumeNext, rememberNext, safeInternalPath } from "@/lib/navigation";

const COOLDOWN_SECONDS = 60;

export default function Login() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const nextParam = params.get("next");
  const invalidLink = params.get("error") === "invalid_link";
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [emailError, setEmailError] = useState<string | null>(null);

  // El destino viaja en ?next=; se recuerda hasta que el enlace mágico vuelva a la app (Index lo consume).
  useEffect(() => {
    rememberNext(nextParam);
  }, [nextParam]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (user) return <Navigate to={safeInternalPath(nextParam) ?? consumeNext() ?? "/"} replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldown > 0) return;
    if (!isValidEmailFormat(email)) {
      setEmailError(EMAIL_FORMAT_MESSAGE);
      return;
    }
    setSubmitting(true);
    try {
      await fetch(REQUEST_MAGIC_LINK_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
    } catch {
      // Intencional: no diferenciar errores del backend al usuario.
    }
    setSubmitting(false);
    setSent(true);
    setCooldown(COOLDOWN_SECONDS);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-12">
          <img src="/logo.svg" alt="" className="h-12 w-12 mx-auto mb-4" />
          <h1 className="text-3xl font-medium tracking-tight">CloudValley</h1>
          <p className="mt-2 text-sm text-muted-foreground">Acceso con enlace mágico</p>
        </div>

        {invalidLink && (
          <div className="mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
            El enlace expiró o ya fue utilizado. Pedí uno nuevo.
          </div>
        )}

        {sent ? (
          <div className="space-y-4 animate-fade-in">
            <p className="text-sm text-foreground text-center">
              Si tu email está habilitado, vas a recibir un enlace de acceso en tu casilla en los próximos minutos.
            </p>
            <Button
              type="button"
              onClick={() => { setSent(false); }}
              disabled={cooldown > 0}
              variant="outline"
              className="w-full h-11"
            >
              {cooldown > 0 ? `Reenviar en ${cooldown}s` : "Enviar otro enlace"}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-3">
            <Input
              type="email"
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              aria-label="Email"
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "login-email-error" : undefined}
              required
              autoFocus
              className="h-11"
            />
            {emailError && (
              <p id="login-email-error" role="alert" className="text-xs text-destructive-dark">
                {emailError}
              </p>
            )}
            <Button type="submit" disabled={submitting || cooldown > 0} className="w-full h-11">
              {submitting
                ? "Enviando…"
                : cooldown > 0
                ? `Esperá ${cooldown}s`
                : "Enviar enlace de acceso"}
            </Button>
            <p className="text-xs text-muted-foreground text-center pt-2">
              Te enviamos un link a tu email. Sin contraseña.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
