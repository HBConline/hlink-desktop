import type {
  TeamSnapshotImportMemberResult,
  TeamSnapshotImportResult,
} from "@/shared/api/tauriTeams";

// ── Import phase derivation ──────────────────────────────────────────────────

export type ImportPhase = "preview" | "confirming" | "result";

export function deriveImportPhase(
  result: TeamSnapshotImportResult | null,
  isConfirming: boolean,
): ImportPhase {
  return result !== null ? "result" : isConfirming ? "confirming" : "preview";
}

// ── Profile-sync failure aggregation ─────────────────────────────────────────

export function getProfileSyncFailures(
  members: TeamSnapshotImportMemberResult[],
): TeamSnapshotImportMemberResult[] {
  return members.filter((m) => m.profileSyncError !== null);
}

// ── Toast message derivation ─────────────────────────────────────────────────

export type ToastOutcome = {
  type: "notice" | "error";
  message: string;
};

export function deriveImportToast(
  result: TeamSnapshotImportResult,
): ToastOutcome {
  const memberCount = result.members.length;
  const totalMemoryErrors = result.members.reduce(
    (sum, m) => sum + m.memoryErrors.length,
    0,
  );
  const profileSyncFailureCount = getProfileSyncFailures(result.members).length;

  if (totalMemoryErrors > 0 || profileSyncFailureCount > 0) {
    const parts: string[] = [];
    if (totalMemoryErrors > 0) {
      parts.push(
        `${totalMemoryErrors} 条记忆恢复失败`,
      );
    }
    if (profileSyncFailureCount > 0) {
      parts.push(
        `${profileSyncFailureCount} 个成员资料同步失败`,
      );
    }
    return {
      type: "error",
      message: `${result.team.name} 已导入，但 ${parts.join("，")}。`,
    };
  }
  return {
    type: "notice",
    message: `已导入 ${result.team.name}，共 ${memberCount} 个成员。`,
  };
}
