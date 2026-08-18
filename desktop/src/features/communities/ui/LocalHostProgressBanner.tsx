import * as React from "react";
import { AlertCircle, LoaderCircle, RefreshCw, UserPlus } from "lucide-react";

import {
  localHostStart,
  localHostStatus,
  onLocalHostPhase,
  onLocalHostProgress,
  onLocalHostWarning,
  type LocalHostPhase,
  type LocalHostProgress,
} from "@/features/communities/localHostApi";
import { clearPendingLocalHost } from "@/features/communities/pendingLocalHost";
import {
  DOWNLOAD_PHASES,
  PHASE_LABELS,
  formatBytes,
  progressPercent,
} from "@/features/communities/ui/localHostProgress";
import { useCommunityOnboarding } from "@/features/onboarding/communityOnboarding";
import { publishProfileToRelay } from "@/shared/api/tauriProfiles";
import { Button } from "@/shared/ui/button";

type LocalHostProgressBannerProps = {
  displayName: string;
  onManualAdd: () => void;
};

/**
 * 无社区时的首启进度横幅：本机托管下载/启动进度。
 *
 * 可靠性契约（spec 硬性要求，不可冻结、不可丢事件）：
 * 1. 订阅先于启动 —— 三个 listen() 全部注册成功后才 invoke local_host_start，
 *    杜绝「事件先到、监听后注册」的丢事件。
 * 2. 完成事实源是 local_host_start 的 Promise 解析（只有 relay 健康才返回），
 *    不依赖事件送达；doneRef 防重入。
 * 3. 挂载时 localHostStatus() 对账兜底：webview 重载丢失监听、下载已完成等
 *    场景直接进入完成态，绝不卡住。
 * 4. 失败绝不静默：错误 + 重试 + 手动添加社区回退。
 */
export function LocalHostProgressBanner({
  displayName,
  onManualAdd,
}: LocalHostProgressBannerProps) {
  const onboarding = useCommunityOnboarding();
  const [phase, setPhase] = React.useState<LocalHostPhase | null>(null);
  const [progress, setProgress] = React.useState<LocalHostProgress | null>(
    null,
  );
  const [warning, setWarning] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"starting" | "done" | "failed">(
    "starting",
  );
  const startedRef = React.useRef(false);
  const doneRef = React.useRef(false);

  const completeReady = React.useCallback(
    (relayUrl: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      setStatus("done");
      setError(null);

      void (async () => {
        // 1. 预发布 kind:0 → App.tsx 的 profile check 直接跳过二次向导。
        //    失败不阻断：降级到 profile 向导（名字后续可改）。
        try {
          await publishProfileToRelay(relayUrl, displayName);
        } catch (cause) {
          console.error(
            "publish_profile_to_relay failed (non-blocking):",
            cause,
          );
        }
        // 2. 让 App.tsx 连接社区（connect → addCommunity → profile check skip）。
        onboarding.start({
          source: "first-community",
          firstCommunityPage: "owned",
          relayUrl,
          communityName: displayName.trim() || "我的社区",
        });
        // 3. 无论 start 返回与否都清标记：返回 false 说明已有同 relay 的
        //    transaction 在进行，同样会走连接流程。
        clearPendingLocalHost();
      })();
    },
    [displayName, onboarding],
  );

  const start = React.useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    setStatus("starting");
    setError(null);
    setWarning(null);
    setProgress(null);
    try {
      // 对账：本机托管已 running（webview 重载丢失监听）→ 直接完成。
      const current = await localHostStatus();
      if (current.running && current.relayUrl) {
        completeReady(current.relayUrl);
        return;
      }
      // local_host_start 幂等（运行中直接返回）；只有 relay 健康才解析。
      const result = await localHostStart(displayName);
      completeReady(result.relayUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStatus("failed");
      startedRef.current = false; // 允许「重试」重新启动
    }
  }, [completeReady, displayName]);

  // 订阅先于启动：三个监听全部注册成功后才调用 start()。
  React.useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    void Promise.all([
      onLocalHostPhase((nextPhase) => {
        if (disposed) return;
        setPhase(nextPhase);
      }),
      onLocalHostProgress((next) => {
        if (disposed) return;
        setProgress(next);
      }),
      onLocalHostWarning((message) => {
        if (disposed) return;
        setWarning(message);
      }),
    ])
      .then((unsubs) => {
        if (disposed) {
          for (const unsub of unsubs) unsub();
          return;
        }
        unlisteners.push(...unsubs);
        void start();
      })
      .catch((cause) => {
        if (disposed) return;
        console.error("local-host listener registration failed:", cause);
        setError(cause instanceof Error ? cause.message : String(cause));
        setStatus("failed");
      });
    return () => {
      disposed = true;
      for (const unlisten of unlisteners) unlisten();
    };
  }, [start]);

  const label = phase ? PHASE_LABELS[phase] : "正在准备本机服务…";
  const percent = phase ? progressPercent(phase, progress) : null;
  const isDownloading = phase ? DOWNLOAD_PHASES.has(phase) : false;

  const retry = () => {
    setStatus("starting");
    void start();
  };

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
      <div
        className="w-full max-w-md rounded-2xl border border-border/60 bg-background/95 p-6 shadow-xl backdrop-blur"
        role="status"
      >
        {status === "failed" ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/15 text-destructive">
              <AlertCircle className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-destructive">{error}</p>
            <div className="flex items-center gap-2">
              <Button onClick={retry} type="button">
                <RefreshCw className="mr-2 h-4 w-4" />
                重试
              </Button>
              <Button onClick={onManualAdd} type="button" variant="outline">
                <UserPlus className="mr-2 h-4 w-4" />
                手动添加社区
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <LoaderCircle className="h-5 w-5 animate-spin text-foreground/60" />
              <p className="text-sm font-medium">{label}</p>
            </div>
            {isDownloading ? (
              <div className="mt-4">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-foreground/70 transition-[width] duration-150"
                    style={{ width: `${percent ?? 0}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-foreground/55">
                  {formatBytes(progress?.downloadedBytes ?? 0)}
                  {progress?.totalBytes
                    ? ` / ${formatBytes(progress.totalBytes)}`
                    : ""}
                  {percent !== null ? `（${percent}%）` : ""}
                </p>
              </div>
            ) : null}
            {warning ? (
              <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-700">
                {warning}
              </p>
            ) : null}
            <p className="mt-4 text-xs leading-5 text-foreground/50">
              正在初始化数据库和频道服务，完成后即可使用。朋友可在频道里通过「邀请」加入。
            </p>
          </>
        )}
      </div>
    </div>
  );
}
