import * as React from "react";
import { AlertCircle, Check, Copy, LoaderCircle } from "lucide-react";

import {
  localHostMintInvite,
  localHostStart,
  onLocalHostPhase,
  onLocalHostProgress,
  onLocalHostWarning,
  type LocalHostInvite,
  type LocalHostPhase,
  type LocalHostProgress,
} from "@/features/communities/localHostApi";
import {
  PHASE_LABELS,
  formatBytes,
  progressPercent as computeProgressPercent,
} from "@/features/communities/ui/localHostProgress";
import { useCommunityOnboarding } from "@/features/onboarding/communityOnboarding";
import { OnboardingFooter } from "@/features/onboarding/ui/OnboardingFooter";
import { writeTextToClipboard } from "@/shared/lib/clipboard";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

type Stage = "naming" | "starting" | "done";

export type LocalHostOnboardingProps = {
  onBack: () => void;
  source?: "first-community" | "add-community";
  onEnter?: () => void;
  compact?: boolean;
};

export function LocalHostOnboarding({
  onBack,
  source = "first-community",
  onEnter,
  compact = false,
}: LocalHostOnboardingProps) {
  const onboarding = useCommunityOnboarding();
  const [stage, setStage] = React.useState<Stage>("naming");
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [currentPhase, setCurrentPhase] =
    React.useState<LocalHostPhase>("relay-start");
  const [progress, setProgress] = React.useState<LocalHostProgress | null>(
    null,
  );
  const [warning, setWarning] = React.useState<string | null>(null);
  const [invite, setInvite] = React.useState<LocalHostInvite | null>(null);
  const [relayUrl, setRelayUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  // 订阅启动进度/阶段/告警事件；卸载时全部解除。
  React.useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    void onLocalHostPhase((phase) => {
      if (!disposed) setCurrentPhase(phase);
    }).then((unlisten) => unlisteners.push(unlisten));
    void onLocalHostProgress((next) => {
      if (!disposed) setProgress(next);
    }).then((unlisten) => unlisteners.push(unlisten));
    void onLocalHostWarning((message) => {
      if (!disposed) setWarning(message);
    }).then((unlisten) => unlisteners.push(unlisten));
    return () => {
      disposed = true;
      for (const unlisten of unlisteners) unlisten();
    };
  }, []);

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setWarning(null);
    setProgress(null);
    setStage("starting");
    try {
      const result = await localHostStart(name);
      const minted = await localHostMintInvite();
      setRelayUrl(result.relayUrl);
      setInvite(minted);
      setStage("done");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStage("naming");
    } finally {
      setBusy(false);
    }
  };

  const enter = () => {
    if (!relayUrl) return;
    const started = onboarding.start({
      source,
      firstCommunityPage: source === "first-community" ? "owned" : undefined,
      relayUrl,
      communityName: name.trim() || "我的社区",
    });
    if (!started) {
      setError("另一个社区的引导流程正在进行中，请先完成或取消它。");
      return;
    }
    onEnter?.();
  };

  const copyInvite = () => {
    if (!invite) return;
    void writeTextToClipboard(invite.url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  const percent = computeProgressPercent(currentPhase, progress);

  const rootClass = compact
    ? "flex w-full flex-col items-center text-center"
    : "flex min-h-[calc(100dvh-15.625rem)] w-full max-w-[620px] flex-col items-center text-center";
  const titleClass = compact
    ? "text-2xl font-normal"
    : "text-title font-normal";

  const errorBox = error ? (
    <div
      className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-left"
      role="alert"
    >
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
        <AlertCircle className="h-4 w-4" />
      </span>
      <span className="text-sm font-medium leading-5 text-destructive">
        {error}
      </span>
    </div>
  ) : null;

  return (
    <div className={rootClass}>
      {stage === "naming" ? (
        <>
          <h1 className={titleClass}>在本机托管社区</h1>
          <p className="mt-3 text-sm leading-6 text-foreground/80">
            你的电脑会运行一个小型服务器,朋友在同一 Wi-Fi 下通过邀请链接加入。
          </p>
          <form className="mt-10 w-full" onSubmit={start}>
            <Input
              aria-label="社区名称"
              autoComplete="off"
              className="mx-auto h-11 w-full max-w-[320px] rounded-full border border-foreground/15 bg-background/35 px-6 text-center text-sm shadow-none placeholder:text-foreground/30"
              maxLength={63}
              onChange={(event) => setName(event.target.value)}
              placeholder="社区名称(可选)"
              spellCheck={false}
              value={name}
            />
            {errorBox ? <div className="mt-5">{errorBox}</div> : null}
            <OnboardingFooter>
              <Button disabled={busy} type="submit">
                开始托管
              </Button>
              <Button
                disabled={busy}
                onClick={onBack}
                type="button"
                variant="ghost"
              >
                返回
              </Button>
            </OnboardingFooter>
          </form>
        </>
      ) : stage === "starting" ? (
        <>
          <div className="flex flex-col items-center gap-4" role="status">
            <LoaderCircle className="h-8 w-8 animate-spin text-foreground/60" />
            <p className="text-sm text-foreground/80">
              {PHASE_LABELS[currentPhase]}
            </p>
          </div>
          {percent !== null ? (
            <div className="mt-8 w-full max-w-[360px]">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                <div
                  className="h-full rounded-full bg-foreground/70 transition-[width] duration-150"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-foreground/55">
                {formatBytes(progress?.downloadedBytes ?? 0)}
                {progress?.totalBytes
                  ? ` / ${formatBytes(progress.totalBytes)}`
                  : ""}
              </p>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <h1 className={titleClass}>社区已就绪</h1>
          <p className="mt-3 text-sm leading-6 text-foreground/80">
            把邀请链接发给朋友,同一 Wi-Fi 下即可加入。
          </p>
          <div className="mt-8 w-full space-y-4 text-left">
            <div className="rounded-xl border border-foreground/10 bg-background/35 px-4 py-3">
              <p className="text-xs text-foreground/55">社区地址</p>
              <code className="mt-1 block truncate font-mono text-xs text-foreground/80">
                {relayUrl ?? ""}
              </code>
            </div>
            <div className="rounded-xl border border-foreground/10 bg-background/35 px-4 py-3">
              <p className="text-xs text-foreground/55">邀请链接</p>
              <div className="mt-1 flex items-center gap-3">
                <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground/80">
                  {invite?.url ?? ""}
                </code>
                <Button
                  aria-label="复制邀请链接"
                  className="h-8 shrink-0 rounded-full px-3"
                  disabled={!invite}
                  onClick={copyInvite}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {copied ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{copied ? "已复制" : "复制"}</span>
                </Button>
              </div>
            </div>
            {warning ? (
              <p className="rounded-xl border border-foreground/10 bg-background/35 px-4 py-3 text-left text-xs leading-5 text-foreground/70">
                {warning}
              </p>
            ) : null}
            {errorBox}
          </div>
          <OnboardingFooter>
            <Button onClick={enter}>进入社区</Button>
            <Button onClick={onBack} type="button" variant="ghost">
              返回
            </Button>
          </OnboardingFooter>
        </>
      )}
    </div>
  );
}
