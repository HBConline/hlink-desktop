import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";

import { loginAccount } from "@/shared/api/tauriIdentity";
import { useSystemColorScheme } from "@/shared/theme/useSystemColorScheme";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Spinner } from "@/shared/ui/spinner";
import { StartupWindowDragRegion } from "@/shared/ui/StartupWindowDragRegion";

/**
 * Account+password unlock screen, shown when a registered account vault exists
 * but no decryptable identity is active this boot (e.g. a re-provisioned or
 * keyring-cleared machine). A correct account+password pair recovers the real
 * identity; the backend persists it so the next boot auto-logs-in.
 */
export function AccountLockedScreen() {
  const queryClient = useQueryClient();
  const systemColorScheme = useSystemColorScheme();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isRevealed, setIsRevealed] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const canSubmit =
    username.trim().length > 0 && password.length > 0 && !isSubmitting;

  const handleSubmit = React.useCallback(async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const identity = await loginAccount(username.trim(), password);
      // Update the identity query cache so useIdentityQuery observers see
      // accountLocked: false, routing the machine gate onward to ready.
      queryClient.setQueryData(["identity"], identity);
    } catch (e) {
      setError(e instanceof Error ? e.message : "登录失败,请重试");
    } finally {
      setIsSubmitting(false);
    }
  }, [canSubmit, username, password, queryClient]);

  return (
    <div
      className="buzz-onboarding-neutral-theme buzz-startup-shell flex items-center justify-center bg-background px-4 py-8 text-foreground"
      data-system-color-scheme={systemColorScheme}
      data-testid="account-locked"
    >
      <StartupWindowDragRegion />
      <div className="relative flex w-full max-w-[380px] flex-col items-center text-center">
        <h1 className="text-3xl font-semibold tracking-tight">账号登录</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          输入你的账号和密码,恢复这台设备上的身份。
        </p>

        <form
          className="mt-8 flex w-full flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <Input
            autoComplete="username"
            autoCorrect="off"
            className="h-11 bg-background"
            data-testid="account-username"
            onChange={(event) => {
              setUsername(event.target.value);
              setError(null);
            }}
            placeholder="用户名"
            spellCheck={false}
            value={username}
          />

          <div className="relative">
            <Input
              autoComplete="current-password"
              autoCorrect="off"
              className="h-11 bg-background pr-10"
              data-testid="account-password"
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
              placeholder="密码"
              spellCheck={false}
              type={isRevealed ? "text" : "password"}
              value={password}
            />
            <Button
              aria-label={isRevealed ? "隐藏密码" : "显示密码"}
              className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
              data-testid="account-password-reveal-toggle"
              disabled={isSubmitting}
              onClick={() => setIsRevealed((current) => !current)}
              size="icon"
              tabIndex={-1}
              type="button"
              variant="ghost"
            >
              {isRevealed ? (
                <EyeOff aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Eye aria-hidden="true" className="h-4 w-4" />
              )}
            </Button>
          </div>

          {error ? (
            <p className="text-center text-sm text-destructive">{error}</p>
          ) : null}

          <Button
            className="mt-2 h-11 w-full"
            data-testid="account-login-submit"
            disabled={!canSubmit}
            type="submit"
          >
            {isSubmitting ? (
              <Spinner aria-label="正在登录" className="h-4 w-4 border-2" />
            ) : (
              "登录"
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
