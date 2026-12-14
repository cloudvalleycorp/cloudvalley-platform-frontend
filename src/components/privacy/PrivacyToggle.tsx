import { Eye, Lock } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import iconStyles from "@/styles/icon.module.css";

type Props = {
  isPublic: boolean;
  onChange: (next: boolean) => void;
  publicLabel?: string;
  privateLabel?: string;
  className?: string;
};

export function PrivacyToggle({
  isPublic,
  onChange,
  publicLabel = "La ven tu equipo y los fondos con los que compartas un reporte que la incluya",
  privateLabel = "Solo la ve tu equipo",
  className,
}: Props) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange(!isPublic);
          }}
          className={cn(
            "hit-target inline-flex items-center justify-center p-1 rounded-btn transition-all duration-150",
            isPublic
              ? "text-text hover:bg-surface-sidebar"
              : "text-text-secondary hover:text-text-secondary hover:bg-surface-sidebar",
            className
          )}
          aria-label={isPublic ? publicLabel : privateLabel}
        >
          {isPublic ? (
            <Eye className={iconStyles.icon} aria-hidden="true" />
          ) : (
            <Lock className={iconStyles.icon} aria-hidden="true" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        {isPublic ? publicLabel : privateLabel}
      </TooltipContent>
    </Tooltip>
  );
}
