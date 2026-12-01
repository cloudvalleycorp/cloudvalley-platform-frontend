import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { withBrand } from "@/components/brand/BrandName";

export function BackLink({ to, label, className }: { to: string; label: string; className?: string }) {
  return (
    <Link
      to={to}
      className={cn(
        "hit-target inline-flex items-center gap-2 text-base text-text-secondary hover:text-text transition-all",
        className,
      )}
    >
      <ArrowLeft size={14} strokeWidth={1.5} /> {withBrand(label)}
    </Link>
  );
}
