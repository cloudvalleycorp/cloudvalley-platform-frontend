import { Link } from "react-router-dom";
import { BrandName } from "@/components/brand/BrandName";

export function BrandMark() {
  return (
    <Link
      to="/"
      className="fixed top-6 left-6 sm:top-8 sm:left-8 z-10 inline-flex items-center gap-2 text-base font-medium tracking-heading text-text hover:text-text-secondary transition-colors"
    >
      <img src="/logo.svg" alt="" className="h-6 w-6 shrink-0" />
      <BrandName title className="text-lg" />
    </Link>
  );
}
