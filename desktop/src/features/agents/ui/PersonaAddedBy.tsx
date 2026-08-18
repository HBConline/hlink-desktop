import { cn } from "@/shared/lib/cn";

type PersonaAddedByProps = {
  className?: string;
  label?: string;
};

export function PersonaAddedBy({
  className,
  label = "你",
}: PersonaAddedByProps) {
  return (
    <p className={cn("truncate text-xs leading-tight", className)}>
      <span className="text-muted-foreground/55">添加者</span>{" "}
      <span className="text-muted-foreground">{label}</span>
    </p>
  );
}
