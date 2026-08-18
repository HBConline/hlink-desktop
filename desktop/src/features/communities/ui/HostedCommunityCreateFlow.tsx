import * as React from "react";
import { AlertCircle, ExternalLink, LoaderCircle } from "lucide-react";

import {
  bindBuilderlabIdentity,
  cancelBuilderlabLogin,
  checkHostedCommunityName,
  clearBuilderlabAuth,
  createHostedCommunity,
  deleteBuilderlabIdentity,
  getBuilderlabAuth,
  HOSTED_COMMUNITY_LIMIT,
  HOSTED_COMMUNITY_SUFFIX,
  hostedCommunityErrorMessage,
  hostedCommunityRelayUrl,
  type BuilderlabAuth,
  type HostedCommunity,
  type HostedNostrIdentity,
  loadHostedCommunityAccount,
  startBuilderlabLogin,
  VALID_HOSTED_COMMUNITY_NAME,
} from "@/features/communities/hostedCommunityApi";
import { useCommunityOnboarding } from "@/features/onboarding/communityOnboarding";
import {
  CHANNEL_FORM_FIELD_CONTROL_CLASS,
  CHANNEL_FORM_FIELD_SHELL_CLASS,
} from "@/features/channels/ui/channelFormStyles";
import { useIdentityQuery } from "@/shared/api/hooks";
import { cn } from "@/shared/lib/cn";
import { safeNpub } from "@/shared/lib/nostrUtils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

type HostedCommunityCreateFlowProps = {
  onComplete: () => void;
};

export function HostedCommunityCreateFlow({
  onComplete,
}: HostedCommunityCreateFlowProps) {
  const onboarding = useCommunityOnboarding();
  const localPubkey = useIdentityQuery().data?.pubkey ?? null;
  const [auth, setAuth] = React.useState<BuilderlabAuth | null>(null);
  const [identity, setIdentity] = React.useState<HostedNostrIdentity | null>(
    null,
  );
  const [communities, setCommunities] = React.useState<HostedCommunity[]>([]);
  const [name, setName] = React.useState("");
  const [availability, setAvailability] = React.useState<boolean | null>(null);
  const [checkingName, setCheckingName] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [action, setAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const loginAttempt = React.useRef(0);
  const signingIn = React.useRef(false);

  const loadAccount = React.useCallback(async () => {
    const account = await loadHostedCommunityAccount();
    setIdentity(account.identity);
    setCommunities(account.communities);
  }, []);

  React.useEffect(() => {
    let active = true;
    void getBuilderlabAuth()
      .then(async (nextAuth) => {
        if (!active) return;
        setAuth(nextAuth);
        if (nextAuth) await loadAccount();
      })
      .catch((cause) => {
        if (active)
          setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      loginAttempt.current += 1;
      if (signingIn.current) {
        signingIn.current = false;
        void cancelBuilderlabLogin().catch(() => {
          // The browser sign-in is already detached from this flow.
          // Cancellation is best-effort cleanup for the native callback.
        });
      }
    };
  }, [loadAccount]);

  const run = async (label: string, operation: () => Promise<void>) => {
    setAction(label);
    setError(null);
    try {
      await operation();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setAction(null);
    }
  };

  const signIn = () => {
    const attempt = ++loginAttempt.current;
    signingIn.current = true;
    setAction("正在登录…");
    setError(null);
    void startBuilderlabLogin()
      .then(async (nextAuth) => {
        if (loginAttempt.current !== attempt) return;
        setAuth(nextAuth);
        await loadAccount();
      })
      .catch((cause) => {
        if (loginAttempt.current !== attempt) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (loginAttempt.current === attempt) {
          signingIn.current = false;
          setAction(null);
        }
      });
  };

  const connectIdentity = () =>
    run("正在连接身份…", async () => {
      const response = await bindBuilderlabIdentity();
      if (response.error) {
        throw new Error(
          hostedCommunityErrorMessage(
            response.error,
            response.correlation_id,
            "无法连接 Hlink 身份。",
          ),
        );
      }
      setIdentity(response.identity ?? null);
      await loadAccount();
    });

  const signOut = () =>
    run("正在退出…", async () => {
      await clearBuilderlabAuth();
      setAuth(null);
      setIdentity(null);
      setCommunities([]);
    });

  const boundPubkey = identity?.pubkey_hex ?? null;
  const identityMismatch = Boolean(
    identity &&
      boundPubkey &&
      localPubkey &&
      boundPubkey.toLowerCase() !== localPubkey.toLowerCase(),
  );
  const localNpub = localPubkey ? safeNpub(localPubkey) : null;

  const switchToDeviceIdentity = () =>
    run("正在切换身份…", async () => {
      const released = await deleteBuilderlabIdentity();
      if (released.error) {
        throw new Error(
          hostedCommunityErrorMessage(
            released.error,
            released.correlation_id,
            "无法断开该账户之前绑定的 Hlink 身份。",
          ),
        );
      }
      const bound = await bindBuilderlabIdentity();
      if (bound.error) {
        await loadAccount();
        throw new Error(
          bound.error.code === "pubkey_already_bound"
            ? "此设备的 Hlink 身份属于另一个 Builderlab 账户。请使用已拥有该身份的账户登录。"
            : hostedCommunityErrorMessage(
                bound.error,
                bound.correlation_id,
                "无法连接此设备的 Hlink 身份。",
              ),
        );
      }
      setIdentity(bound.identity ?? null);
      await loadAccount();
    });

  const normalizedName = name.trim().toLowerCase();
  const validName =
    normalizedName.length <= 63 &&
    VALID_HOSTED_COMMUNITY_NAME.test(normalizedName);
  const atCommunityLimit = communities.length >= HOSTED_COMMUNITY_LIMIT;
  const ready = Boolean(auth && identity && !identityMismatch);

  React.useEffect(() => {
    if (!ready || !normalizedName || !validName) {
      setCheckingName(false);
      return;
    }
    let cancelled = false;
    setCheckingName(true);
    const handle = window.setTimeout(() => {
      void checkHostedCommunityName(normalizedName)
        .then((response) => {
          if (!cancelled)
            setAvailability(
              response.error ? null : (response.available ?? false),
            );
        })
        .catch(() => {
          if (!cancelled) setAvailability(null);
        })
        .finally(() => {
          if (!cancelled) setCheckingName(false);
        });
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [normalizedName, ready, validName]);

  const create = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validName || !identity || identityMismatch || atCommunityLimit) return;
    void run("正在创建社区…", async () => {
      const available = await checkHostedCommunityName(normalizedName);
      if (available.error || !available.available) {
        setAvailability(false);
        throw new Error(
          hostedCommunityErrorMessage(
            available.error,
            available.correlation_id,
            "该 Hlink 地址已被占用。",
          ),
        );
      }
      const response = await createHostedCommunity(normalizedName);
      if (response.error || !response.community) {
        throw new Error(
          hostedCommunityErrorMessage(
            response.error,
            response.correlation_id,
            "无法创建社区。",
          ),
        );
      }
      const relayUrl = hostedCommunityRelayUrl(response.community);
      if (!relayUrl) {
        throw new Error(
          "社区已创建,但 Builderlab 未返回其社区 URL。请稍后在设置中重新连接。",
        );
      }
      const started = onboarding.start({
        source: "add-community",
        relayUrl,
        communityName: response.community.name ?? response.community.slug,
      });
      if (!started) {
        throw new Error(
          "请先完成正在进行的社区连接,然后再试一次。",
        );
      }
      onComplete();
    });
  };

  const errorBox = error ? (
    <div
      className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4"
      role="alert"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      <p className="text-sm leading-5 text-destructive">{error}</p>
    </div>
  ) : null;

  if (loading) {
    return (
      <div className="flex min-h-40 items-center justify-center" role="status">
        <LoaderCircle className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="sr-only">正在检查登录状态</span>
      </div>
    );
  }

  if (!auth) {
    return (
      <div className="space-y-5">
        <p className="text-sm leading-6 text-muted-foreground">
          使用 Builderlab 登录以创建和托管社区。Hlink 将打开你的浏览器,然后再带你回到这里。
        </p>
        {errorBox}
        <div className="flex justify-end pt-1">
          <Button disabled={Boolean(action)} onClick={signIn} type="button">
            {action === "正在登录…" ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : null}
            {action ?? "继续前往 Builderlab"}
            {action ? null : <ExternalLink className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="space-y-5">
        <p className="text-sm leading-6 text-muted-foreground">
          将此设备的 Hlink 身份连接到你的 Builderlab 账户。你的私钥保留在此设备上。
        </p>
        {errorBox}
        <div className="flex justify-end gap-2 pt-1">
          <Button
            disabled={Boolean(action)}
            onClick={() => void signOut()}
            type="button"
            variant="outline"
          >
            使用其他账户
          </Button>
          <Button
            disabled={Boolean(action)}
            onClick={() => void connectIdentity()}
            type="button"
          >
            {action ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
            {action ?? "连接并继续"}
          </Button>
        </div>
      </div>
    );
  }

  if (identityMismatch) {
    return (
      <div className="space-y-5">
        <p className="text-sm leading-6 text-muted-foreground">
          此 Builderlab 账户使用了不同的 Hlink 身份。将其切换到此设备,或使用其他账户登录。
        </p>
        <div className="rounded-xl bg-muted/40 px-4 py-3 font-mono text-xs text-muted-foreground">
          <p className="break-all">账户: {identity.npub ?? boundPubkey}</p>
          <p className="mt-1 break-all">
            此设备: {localNpub ?? localPubkey}
          </p>
        </div>
        {errorBox}
        <div className="flex justify-end gap-2 pt-1">
          <Button
            disabled={Boolean(action)}
            onClick={() => void signOut()}
            type="button"
            variant="outline"
          >
            使用其他账户
          </Button>
          <Button
            disabled={Boolean(action)}
            onClick={() => void switchToDeviceIdentity()}
            type="button"
          >
            {action ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
            {action ?? "使用此设备"}
          </Button>
        </div>
      </div>
    );
  }

  const feedback = atCommunityLimit
    ? `你已达到 ${HOSTED_COMMUNITY_LIMIT} 个托管社区的上限。`
    : name && !validName
      ? "请使用小写字母、数字和单个连字符。"
      : checkingName
        ? "正在检查可用性…"
        : availability === false
          ? "该地址已被占用。"
          : availability === true
            ? "该地址可用。"
            : "创建社区后无法更改此地址。";

  return (
    <form className="space-y-5" onSubmit={create}>
      <div className="space-y-1.5">
        <label
          className="text-sm font-medium text-foreground"
          htmlFor="hosted-community-create-name"
        >
          社区地址
        </label>
        <div
          className={cn(
            "flex min-h-11 items-center px-3",
            CHANNEL_FORM_FIELD_SHELL_CLASS,
          )}
        >
          <Input
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            autoFocus
            className={cn(
              "h-8 min-w-0 px-0 py-0 leading-6",
              CHANNEL_FORM_FIELD_CONTROL_CLASS,
            )}
            data-testid="hosted-community-create-name"
            disabled={Boolean(action) || atCommunityLimit}
            id="hosted-community-create-name"
            maxLength={63}
            onChange={(event) => {
              setName(event.target.value.toLowerCase());
              setAvailability(null);
              setError(null);
            }}
            placeholder="north-star"
            spellCheck={false}
            value={name}
          />
          <span className="shrink-0 text-sm text-muted-foreground/70">
            .{HOSTED_COMMUNITY_SUFFIX}
          </span>
        </div>
        <p
          className={cn(
            "text-xs leading-5",
            availability === false || (name && !validName)
              ? "text-destructive"
              : "text-muted-foreground",
          )}
        >
          {feedback}
        </p>
      </div>
      {errorBox}
      <div className="flex justify-end pt-1">
        <Button
          data-testid="hosted-community-create-submit"
          disabled={
            !validName ||
            availability === false ||
            checkingName ||
            Boolean(action) ||
            atCommunityLimit
          }
          type="submit"
        >
          {action ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
          {action ?? "创建社区"}
        </Button>
      </div>
    </form>
  );
}
