import { AlertCircle } from "lucide-react";

import type { ProjectWorkItemSection } from "@/features/projects/projectWorkItems";
import { Button } from "@/shared/ui/button";

const SECTION_LABELS: Record<ProjectWorkItemSection, string> = {
  comments: "评论",
  "pull-request-updates": "合并请求更新",
  statuses: "状态",
};

type ProjectsWorkItemsLoadNoticeProps = {
  error: unknown;
  failedSections: ProjectWorkItemSection[];
  isRetrying: boolean;
  onRetry: () => void;
  subject: "议题" | "项目动态" | "合并请求";
};

/** Displays full and partial aggregate work-item failures with a retry action. */
export function ProjectsWorkItemsLoadNotice({
  error,
  failedSections,
  isRetrying,
  onRetry,
  subject,
}: ProjectsWorkItemsLoadNoticeProps) {
  if (!error && failedSections.length === 0) return null;

  const detailSubject =
    subject === "合并请求"
      ? "合并请求"
      : subject === "议题"
        ? "议题"
        : subject;
  const title = error
    ? `无法加载${subject}。`
    : `部分${detailSubject}详情无法加载。`;
  const description = error
    ? error instanceof Error
      ? error.message
      : "中继请求失败。"
    : `缺少${failedSections
        .map((section) => SECTION_LABELS[section])
        .join("、")}。下方显示可用的结果。`;

  return (
    <div
      className="flex items-start gap-3 border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
      role="alert"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-muted-foreground">{description}</p>
      </div>
      <Button
        disabled={isRetrying}
        onClick={onRetry}
        size="sm"
        variant="outline"
      >
        {isRetrying ? "重试中…" : "重试"}
      </Button>
    </div>
  );
}
