import type {
  LocalHostPhase,
  LocalHostProgress,
} from "@/features/communities/localHostApi";

export const PHASE_LABELS: Record<LocalHostPhase, string> = {
  "postgres-download": "正在下载 PostgreSQL…",
  "postgres-initdb": "正在初始化数据库…",
  "postgres-start": "正在启动 PostgreSQL…",
  "redis-download": "正在下载 Redis…",
  "redis-start": "正在启动 Redis…",
  "minio-download": "正在下载 MinIO…",
  "minio-start": "正在启动 MinIO…",
  "relay-start": "正在启动 relay…",
  ready: "正在完成…",
};

export const DOWNLOAD_PHASES = new Set<LocalHostPhase>([
  "postgres-download",
  "redis-download",
  "minio-download",
]);

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1
    ? `${mb.toFixed(0)} MB`
    : `${Math.max(bytes / 1024, 1).toFixed(0)} KB`;
}

/** 下载阶段且 totalBytes 已知时返回 0-100 百分比，否则 null。 */
export function progressPercent(
  phase: LocalHostPhase,
  progress: LocalHostProgress | null,
): number | null {
  return DOWNLOAD_PHASES.has(phase) && progress?.totalBytes
    ? Math.min(
        100,
        Math.round((progress.downloadedBytes / progress.totalBytes) * 100),
      )
    : null;
}
