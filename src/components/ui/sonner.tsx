import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="group"
      containerAriaLabel="Avisos"
      toastOptions={{
        classNames: {
          // group-data-[sonner-toaster]: misma especificidad que el gancho .toaster de shadcn, para ganarle al estilo de sonner.
          toast:
            "group toast font-sans group-data-[sonner-toaster]:bg-bg group-data-[sonner-toaster]:text-text group-data-[sonner-toaster]:border-border group-data-[sonner-toaster]:shadow-float",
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
