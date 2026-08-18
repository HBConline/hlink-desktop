import { cn } from "@/shared/lib/cn";

export function AgentDefinitionMetadata({
  className,
  isBuiltIn,
  model,
  runtime,
}: {
  className?: string;
  isBuiltIn: boolean;
  model: string | null;
  runtime: string | null;
}) {
  const items = [
    {
      label: "类型",
      value: isBuiltIn ? "内置 Agent" : "自定义 Agent",
    },
    {
      label: "首选模型",
      value: model ?? "使用应用默认值",
    },
    {
      label: "首选运行框架",
      value: runtime ?? "使用应用默认值",
    },
  ];

  return (
    <div
      className={cn("rounded-lg border border-border/70 bg-card/70", className)}
      data-testid="agent-definition-metadata"
    >
      <div className="grid sm:grid-cols-3">
        {items.map((item, index) => (
          <div
            className={cn(
              "relative px-4 py-3",
              index > 0 &&
                "border-t border-border/60 sm:border-t-0 sm:before:absolute sm:before:bottom-3 sm:before:left-0 sm:before:top-3 sm:before:w-px sm:before:bg-border/70",
            )}
            key={item.label}
          >
            <p className="text-xs font-semibold text-muted-foreground">
              {item.label}
            </p>
            <p className="mt-2 text-sm font-medium text-foreground">
              {item.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
