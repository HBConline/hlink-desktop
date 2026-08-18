import * as React from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

import { setPendingLocalHost } from "@/features/communities/pendingLocalHost";
import { createLocalIdentity } from "@/shared/api/tauriIdentity";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

type FirstRunSetupProps = {
  complete: (pubkey: string) => void;
};

/** 新用户唯一窗口：填名字 → 持久化身份 → 进主页面（进度条横幅接管）。 */
export function FirstRunSetup({ complete }: FirstRunSetupProps) {
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const identity = await createLocalIdentity();
      // 先写标记再 complete：标记必须在 stage 变 ready、主页面渲染前落盘，
      // 否则 AppShell 读不到标记、进度条横幅不会出现。
      setPendingLocalHost({ communityName: trimmed });
      complete(identity.pubkey);
    } catch (cause) {
      // 身份未持久化前不推进；显示错误让用户重试。
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  };

  return (
    <div className="buzz-onboarding-neutral-theme buzz-startup-shell flex items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="flex w-full max-w-[420px] flex-col items-center text-center">
        <h1 className="text-2xl font-semibold">欢迎使用 Hlink</h1>
        <p className="mt-3 text-sm leading-6 text-foreground/80">
          输入你的名字即可开始。系统会自动初始化数据库和频道服务，完成后即可使用。
        </p>
        <form className="mt-10 w-full" onSubmit={handleSubmit}>
          <Input
            aria-label="你的名字"
            autoComplete="off"
            className="h-11 w-full rounded-full border border-foreground/15 bg-background/35 px-6 text-center text-sm shadow-none placeholder:text-foreground/30"
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder="你的名字"
            spellCheck={false}
            value={name}
          />
          {error ? (
            <p
              className="mt-4 text-sm font-medium text-destructive"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <Button
            className="mt-6"
            disabled={!name.trim() || busy}
            type="submit"
          >
            {busy ? (
              <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="mr-2 h-4 w-4" />
            )}
            {busy ? "正在创建身份…" : "开始"}
          </Button>
        </form>
      </div>
    </div>
  );
}
