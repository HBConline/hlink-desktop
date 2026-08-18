import { toast } from "sonner";

export function showAgentProfileSyncWarning(
  agentName: string,
  profileSyncError: string | null,
) {
  if (!profileSyncError) return;
  toast.warning(
    `${agentName} 已保存，但中继资料同步失败：${profileSyncError}。中继可能仍显示旧名称 — 请重启智能体以重试同步。`,
  );
}
