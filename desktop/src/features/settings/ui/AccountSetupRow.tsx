import { Eye, EyeOff, KeyRound } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import {
  createAccount,
  getAccount,
  hasAccount,
} from "@/shared/api/tauriIdentity";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Spinner } from "@/shared/ui/spinner";

const ACCOUNT_PASSWORD_MIN_LEN = 8;

/**
 * Settings row for the account+password login credential. Registers a
 * username + password that encrypts the current identity key (NIP-49), so the
 * user can sign back in with a human-memorable pair instead of a raw `nsec`.
 * The row flips between "set up" (no account) and a registered summary.
 */
export function AccountSetupRow() {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = React.useState(false);
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isRevealed, setIsRevealed] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [registered, setRegistered] = React.useState<{
    username: string;
  } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const exists = await hasAccount();
        if (cancelled) return;
        if (exists) {
          const account = await getAccount();
          if (cancelled) return;
          setRegistered(account ? { username: account.username } : null);
        }
      } catch {
        // Non-fatal: leave the row in the "set up" state on read errors.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const canSubmit =
    username.trim().length > 0 &&
    password.length >= ACCOUNT_PASSWORD_MIN_LEN &&
    !isSubmitting;

  const handleSubmit = React.useCallback(async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const identity = await createAccount(username.trim(), password);
      queryClient.setQueryData(["identity"], identity);
      setRegistered({ username: username.trim() });
      toast.success("账号已设置,以后可用账号+密码登录");
      setIsOpen(false);
      setUsername("");
      setPassword("");
      setIsRevealed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "设置失败,请重试");
    } finally {
      setIsSubmitting(false);
    }
  }, [canSubmit, username, password, queryClient]);

  const registeredUsername = registered?.username;

  return (
    <>
      <div className="px-4 py-3" data-testid="profile-account-row">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium">账号</p>
            <p className="text-sm text-muted-foreground/70">
              {registeredUsername
                ? `已注册:${registeredUsername}`
                : "设置账号+密码,换设备或密钥丢失时可恢复身份"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {registeredUsername ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-sm font-medium text-foreground"
                data-testid="profile-account-registered"
              >
                <KeyRound className="h-4 w-4 shrink-0" />
                已注册
              </span>
            ) : (
              <Button
                className="rounded-full"
                data-testid="profile-account-setup"
                onClick={() => {
                  setError(null);
                  setIsOpen(true);
                }}
                type="button"
                variant="secondary"
              >
                <KeyRound className="h-4 w-4 shrink-0" />
                设置账号密码
              </Button>
            )}
          </div>
        </div>
      </div>

      <Dialog onOpenChange={setIsOpen} open={isOpen}>
        <DialogContent className="max-w-md" data-testid="account-setup-dialog">
          <DialogHeader className="pr-8">
            <DialogTitle>设置账号密码</DialogTitle>
            <DialogDescription>
              用账号+密码加密你的身份密钥。以后在这台设备上丢失密钥时,用它找回身份。
            </DialogDescription>
          </DialogHeader>

          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit();
            }}
          >
            <Input
              autoComplete="username"
              autoCorrect="off"
              data-testid="account-setup-username"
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
                autoComplete="new-password"
                autoCorrect="off"
                className="pr-10"
                data-testid="account-setup-password"
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError(null);
                }}
                placeholder={`密码(至少 ${ACCOUNT_PASSWORD_MIN_LEN} 个字符)`}
                spellCheck={false}
                type={isRevealed ? "text" : "password"}
                value={password}
              />
              <Button
                aria-label={isRevealed ? "隐藏密码" : "显示密码"}
                className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                data-testid="account-setup-password-reveal-toggle"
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
              <p className="text-sm text-destructive">{error}</p>
            ) : null}

            <Button
              className="mt-1 w-full"
              data-testid="account-setup-submit"
              disabled={!canSubmit}
              type="submit"
            >
              {isSubmitting ? (
                <Spinner aria-label="正在设置" className="h-4 w-4 border-2" />
              ) : (
                "保存账号"
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
