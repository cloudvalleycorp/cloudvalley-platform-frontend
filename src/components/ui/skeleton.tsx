import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded-btn bg-pill-bg", className)} {...props} />;
}

export { Skeleton };
