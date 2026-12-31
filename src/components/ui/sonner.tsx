import { useEffect } from "react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  // sonner 1.7 fija "Close toast" en inglés y no deja cambiarlo por opciones: se pone el nombre en español al aparecer cada botón.
  useEffect(() => {
    const label = () =>
      document.querySelectorAll<HTMLElement>("[data-sonner-toast] [data-close-button]").forEach((b) => b.setAttribute("aria-label", "Cerrar aviso"));
    label();
    const observer = new MutationObserver(label);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="group"
      containerAriaLabel="Avisos"
      closeButton
      toastOptions={{
        classNames: {
          // group-data-[sonner-toaster]: misma especificidad que el gancho .toaster de shadcn, para ganarle al estilo de sonner.
          toast:
            "group toast font-sans group-data-[sonner-toaster]:bg-bg group-data-[sonner-toaster]:text-text group-data-[sonner-toaster]:border-border group-data-[sonner-toaster]:shadow-float",
          // El botón de cerrar de 20 px suma el área táctil del sistema (hit-target).
          closeButton: "hit-target",
          description: "group-[.toast]:text-text-secondary",
          actionButton: "group-[.toast]:bg-btn-primary-bg group-[.toast]:text-btn-primary-text",
          cancelButton: "group-[.toast]:bg-surface-sidebar group-[.toast]:text-text-secondary",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
