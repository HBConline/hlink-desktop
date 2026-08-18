import * as React from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Unlink,
} from "lucide-react";

import { useIdentityQuery } from "@/shared/api/hooks";
import {
  HOSTED_COMMUNITY_LIMIT as MAX_COMMUNITIES,
  HOSTED_COMMUNITY_SUFFIX as HOST_SUFFIX,
  hostedCommunityErrorMessage as errorMessage,
  hostedCommunityRelayUrl as relayUrl,
  type BuilderlabAuth,
  type HostedCommunityAvailabilityResponse as AvailabilityResponse,
  type HostedCommunitiesResponse as CommunitiesResponse,
  type HostedCommunity,
  type HostedCommunityMutationResponse as CommunityMutationResponse,
  type HostedIdentityResponse as IdentityResponse,
  type HostedNostrIdentity as NostrIdentity,
  VALID_HOSTED_COMMUNITY_NAME as VALID_NAME,
} from "@/features/communities/hostedCommunityApi";
import { CommunityIconSettingsCard } from "@/features/communities/ui/CommunityIconSettingsCard";
import { useCommunities } from "@/features/communities/useCommunities";
import { safeNpub } from "@/shared/lib/nostrUtils";
import { useCommunityOnboarding } from "@/features/onboarding/communityOnboarding";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button, buttonVariants } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { SettingsSectionHeader } from "./SettingsSectionHeader";

function relayHost(url: string | null | undefined) {
  if (!url) return null;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

export function HostedCommunitiesSettingsCard() {
  const onboarding = useCommunityOnboarding();
  const { activeCommunity } = useCommunities();
  const localPubkey = useIdentityQuery().data?.pubkey ?? null;
  const [auth, setAuth] = React.useState<BuilderlabAuth | null>(null);
  const [communities, setCommunities] = React.useState<HostedCommunity[]>([]);
  const [identity, setIdentity] = React.useState<NostrIdentity | null>(null);
  const [name, setName] = React.useState("");
  const [availability, setAvailability] = React.useState<boolean | null>(null);
  const [checkingName, setCheckingName] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [action, setAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const loadAccount = React.useCallback(async () => {
    setError(null);
    const [identityResponse, communitiesResponse] = await Promise.all([
      invoke<IdentityResponse>("get_builderlab_nostr_identity"),
      invoke<CommunitiesResponse>("list_builderlab_communities"),
    ]);
    if (
      identityResponse.error &&
      identityResponse.error.code !== "unauthorized" &&
      // `missing_mapping` (setup_needed) just means this account hasn't linked a
      // Hlink identity yet — that's the connect-card empty state, not an error to
      // surface at the top of the page.
      !identityResponse.error.setup_needed
    ) {
      throw new Error(
        errorMessage(
          identityResponse.error,
          identityResponse.correlation_id,
          "无法加载已连接的 Hlink 身份。",
        ),
      );
    }
    if (communitiesResponse.error && !communitiesResponse.error.setup_needed) {
      throw new Error(
        errorMessage(
          communitiesResponse.error,
          communitiesResponse.correlation_id,
          "无法加载社区。",
        ),
      );
    }
    setIdentity(identityResponse.identity ?? null);
    setCommunities(communitiesResponse.communities ?? []);
  }, []);

  React.useEffect(() => {
    let active = true;
    void invoke<BuilderlabAuth | null>("get_builderlab_auth")
      .then(async (nextAuth) => {
        if (!active) return;
        setAuth(nextAuth);
        if (nextAuth) await loadAccount();
      })
      .catch((cause) => {
        if (active) setError(String(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadAccount]);

  // Returns whether the operation completed without throwing so callers (e.g.
  // dialogs) can close themselves only on success.
  const run = async (label: string, operation: () => Promise<void>) => {
    setAction(label);
    setError(null);
    try {
      await operation();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      setAction(null);
    }
  };

  const signIn = () =>
    run("正在登录…", async () => {
      const nextAuth = await invoke<BuilderlabAuth>("start_builderlab_login");
      setAuth(nextAuth);
      await loadAccount();
    });

  const signOut = () =>
    run("正在退出登录…", async () => {
      await invoke("clear_builderlab_auth");
      setAuth(null);
      setIdentity(null);
      setCommunities([]);
      setName("");
      setAvailability(null);
    });

  const connectIdentity = () =>
    run("正在连接 Hlink 身份…", async () => {
      const response = await invoke<IdentityResponse>(
        "bind_builderlab_nostr_identity",
      );
      if (response.error) {
        throw new Error(
          errorMessage(
            response.error,
            response.correlation_id,
            "无法连接 Hlink 身份。",
          ),
        );
      }
      setIdentity(response.identity ?? null);
      await loadAccount();
    });

  const unpairIdentity = () =>
    run("正在解除身份关联…", async () => {
      const response = await invoke<IdentityResponse>(
        "delete_builderlab_nostr_identity",
      );
      if (response.error) {
        throw new Error(
          errorMessage(
            response.error,
            response.correlation_id,
            "无法解除 Hlink 身份关联。",
          ),
        );
      }
      setIdentity(null);
      await loadAccount();
    });

  // The Builderlab account can be bound to an npub that differs from the key
  // this Desktop is currently signing with (e.g. you signed into an email tied
  // to a different test identity). When that happens the community list and
  // Connect buttons operate on the *bound* npub's communities, so "Connect"
  // would drop you into a relay your local key isn't a member of. Detect it and
  // block Connect + Create until the identities match.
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
      // The account is bound to a different npub, so re-binding directly returns
      // identity_already_bound. Release the current binding first, then bind
      // this device's key. If the local key is reserved by another Builderlab
      // account, the bind fails with pubkey_already_bound — surface that instead
      // of leaving the swap half-finished silently.
      const released = await invoke<IdentityResponse>(
        "delete_builderlab_nostr_identity",
      );
      if (released.error) {
        throw new Error(
          errorMessage(
            released.error,
            released.correlation_id,
            "无法解除先前连接的 Hlink 身份。",
          ),
        );
      }
      const bound = await invoke<IdentityResponse>(
        "bind_builderlab_nostr_identity",
      );
      if (bound.error) {
        // Refresh so the UI reflects the now-unbound account before surfacing
        // the reason the swap could not complete.
        await loadAccount();
        throw new Error(
          bound.error.code === "pubkey_already_bound"
            ? "此设备的 Hlink 身份已被另一个 Builderlab 账户保留,因此无法在此连接。请使用该账户登录,或先将身份转移到该账户。"
            : errorMessage(
                bound.error,
                bound.correlation_id,
                "无法连接此设备的 Hlink 身份。",
              ),
        );
      }
      setIdentity(bound.identity ?? null);
      await loadAccount();
    });

  const archiveCommunity = (community: HostedCommunity) => {
    if (!community.id) return Promise.resolve(false);
    return run("正在归档社区…", async () => {
      const response = await invoke<CommunityMutationResponse>(
        "archive_builderlab_community",
        { communityId: community.id },
      );
      // Treat a returned archived timestamp as success even if the payload also
      // carries a soft error (existing connections may take time to close).
      if (response.error && !response.community?.archived_at) {
        throw new Error(
          errorMessage(
            response.error,
            response.correlation_id,
            "无法归档社区。",
          ),
        );
      }
      await loadAccount();
    });
  };

  const unarchiveCommunity = (community: HostedCommunity) => {
    if (!community.id) return Promise.resolve(false);
    return run("正在取消归档社区…", async () => {
      const response = await invoke<CommunityMutationResponse>(
        "unarchive_builderlab_community",
        { communityId: community.id },
      );
      if (response.error && response.community?.archived_at !== null) {
        throw new Error(
          errorMessage(
            response.error,
            response.correlation_id,
            "无法取消归档社区。",
          ),
        );
      }
      await loadAccount();
    });
  };

  const transferCommunity = (community: HostedCommunity, npub: string) =>
    run("正在转移所有权…", async () => {
      const response = await invoke<CommunityMutationResponse>(
        "transfer_builderlab_community",
        { communityId: community.id, transfereeNpub: npub },
      );
      if (response.error) {
        throw new Error(
          errorMessage(
            response.error,
            response.correlation_id,
            "无法转移所有权。",
          ),
        );
      }
      await loadAccount();
    });

  const normalizedName = name.trim().toLowerCase();
  const validName =
    normalizedName.length <= 63 && VALID_NAME.test(normalizedName);

  // Debounced typeahead availability check: once the user pauses on a valid
  // address, check it ~500ms later so the result is ready before they click
  // Create (no separate "check" click). onChange clears the previous result, so
  // the indicator reflects the current input while typing.
  React.useEffect(() => {
    if (!identity || identityMismatch || !normalizedName || !validName) {
      setCheckingName(false);
      return;
    }
    let cancelled = false;
    setCheckingName(true);
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await invoke<AvailabilityResponse>(
            "check_builderlab_community_name",
            { name: normalizedName },
          );
          if (cancelled) return;
          setAvailability(
            response.error ? null : (response.available ?? false),
          );
        } catch {
          if (!cancelled) setAvailability(null);
        } finally {
          if (!cancelled) setCheckingName(false);
        }
      })();
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [normalizedName, validName, identity, identityMismatch]);

  const createCommunity = (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !validName ||
      !identity ||
      identityMismatch ||
      communities.length >= MAX_COMMUNITIES
    )
      return;
    void run("正在创建社区…", async () => {
      const availabilityResponse = await invoke<AvailabilityResponse>(
        "check_builderlab_community_name",
        { name: normalizedName },
      );
      if (availabilityResponse.error || !availabilityResponse.available) {
        setAvailability(false);
        throw new Error(
          errorMessage(
            availabilityResponse.error,
            availabilityResponse.correlation_id,
            "该 Hlink 地址已被占用。",
          ),
        );
      }
      const response = await invoke<CommunityMutationResponse>(
        "create_builderlab_community",
        { name: normalizedName },
      );
      if (response.error || !response.community) {
        throw new Error(
          errorMessage(
            response.error,
            response.correlation_id,
            "无法创建社区。",
          ),
        );
      }
      const url = relayUrl(response.community);
      if (!url)
        throw new Error("新社区未返回 relay 地址。");
      setName("");
      setAvailability(null);
      await loadAccount();
      if (
        !onboarding.start({
          source: "add-community",
          relayUrl: url,
          communityName: response.community.name ?? normalizedName,
        })
      ) {
        throw new Error(
          "另一个社区正在连接中。请先完成它再连接此社区。",
        );
      }
    });
  };

  const busy = action != null;
  const atCommunityLimit = communities.length >= MAX_COMMUNITIES;

  return (
    <section className="space-y-6" data-testid="hosted-communities-settings">
      <SettingsSectionHeader
        title="托管社区"
        description="Hlink 可与任何 relay 配合使用。此页面仅用于 Block 提供的 relay 托管 — 使用 Builderlab 账户登录即可创建和管理 Block 托管的社区。Builderlab 登录仅在此页面使用。"
      />

      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="h-4 w-4 animate-spin" /> 正在检查登录…
        </div>
      ) : !auth ? (
        <div className="rounded-xl border border-border/70 p-5">
          <h3 className="font-medium">登录以管理托管社区</h3>
          <p
            className="mt-2 max-w-2xl text-sm text-muted-foreground/70"
            data-settings-subcopy
          >
            身份验证会在你的浏览器中打开,并安全地返回 Hlink。你无需登录即可使用应用的所有其他部分。
          </p>
          <Button
            className="mt-4"
            disabled={busy}
            onClick={() => void signIn()}
          >
            {action ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="h-4 w-4" />
            )}
            {action ?? "使用 Builderlab 登录"}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-4">
            <div>
              <p className="text-sm font-medium">
                {auth.name || auth.email || "Builderlab 账户"}
              </p>
              {auth.name && auth.email ? (
                <p className="text-xs text-muted-foreground">{auth.email}</p>
              ) : null}
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void signOut()}
            >
              <LogOut className="h-4 w-4" /> 退出登录
            </Button>
          </div>

          {!identity ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-5">
              <h3 className="font-medium">
                将此账户关联到你的 Hlink 身份
              </h3>
              <p
                className="mt-2 text-sm text-muted-foreground/70"
                data-settings-subcopy
              >
                此 Builderlab 账户尚未关联 Hlink 身份。连接此设备的密钥即可在其下创建并拥有社区 — Hlink 会在本地签署一次性质询,因此你的私钥绝不会离开桌面应用。
              </p>
              <Button
                className="mt-4"
                disabled={busy}
                onClick={() => void connectIdentity()}
              >
                {action ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : null}
                {action ?? "连接 Hlink 身份"}
              </Button>
            </div>
          ) : identityMismatch ? (
            <div className="rounded-xl border border-amber-500/50 bg-amber-500/5 p-5">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <h3 className="font-medium">
                    此账户连接到了不同的 Hlink 身份
                  </h3>
                  <p
                    className="mt-2 text-sm text-muted-foreground/70"
                    data-settings-subcopy
                  >
                    你的 Builderlab 账户在另一个 Hlink 密钥下拥有社区,因此在此连接会加入此设备并非成员的一个 relay。在身份匹配之前,创建和连接操作将暂停。
                  </p>
                  <dl className="mt-3 space-y-1 text-xs">
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-muted-foreground">账户使用</dt>
                      <dd className="font-mono">
                        {identity.npub ?? boundPubkey}
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-muted-foreground">此设备</dt>
                      <dd className="font-mono">{localNpub ?? localPubkey}</dd>
                    </div>
                  </dl>
                </div>
              </div>
              <Button
                className="mt-4"
                disabled={busy}
                onClick={() => void switchToDeviceIdentity()}
              >
                {action ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : null}
                {action ?? "切换到此设备的身份"}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Hlink
                身份已连接
                {identity.npub ? (
                  <span className="font-mono text-xs">{identity.npub}</span>
                ) : null}
              </div>
              <UnpairIdentityButton
                busy={busy}
                onConfirm={() => void unpairIdentity()}
              />
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-medium">
                你的社区
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  已用 {communities.length} / {MAX_COMMUNITIES}
                </span>
              </h3>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void run("正在刷新…", loadAccount)}
              >
                <RefreshCw className="h-4 w-4" /> 刷新
              </Button>
            </div>
            {communities.length === 0 ? (
              <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                还没有托管社区。
              </p>
            ) : (
              <ul className="space-y-2">
                {[...communities]
                  .sort(
                    (a, b) =>
                      Number(Boolean(a.archived_at)) -
                      Number(Boolean(b.archived_at)),
                  )
                  .map((community, index) => (
                    <CommunityRow
                      key={community.id ?? community.normalized_host ?? index}
                      community={community}
                      busy={busy}
                      canConnect={!identityMismatch}
                      showIconPicker={
                        relayHost(relayUrl(community)) ===
                        relayHost(activeCommunity?.relayUrl)
                      }
                      onConnect={() => {
                        const url = relayUrl(community);
                        if (url)
                          onboarding.start({
                            source: "add-community",
                            relayUrl: url,
                            communityName: community.name,
                          });
                      }}
                      onArchive={() => void archiveCommunity(community)}
                      onUnarchive={() => void unarchiveCommunity(community)}
                      onTransfer={(npub) => transferCommunity(community, npub)}
                    />
                  ))}
              </ul>
            )}
          </div>

          <form
            className="space-y-4 rounded-xl border border-border/70 p-5"
            onSubmit={createCommunity}
          >
            <div>
              <h3 className="font-medium">创建社区</h3>
              <p
                className="mt-1 text-sm text-muted-foreground/70"
                data-settings-subcopy
              >
                选择你的团队用来连接的地址。
              </p>
            </div>
            {atCommunityLimit ? (
              <p className="text-sm text-muted-foreground">
                你已达到 {MAX_COMMUNITIES} 个托管社区的上限。在创建新社区前,请先转移一个以腾出位置。
              </p>
            ) : null}
            <div className="flex max-w-xl items-center gap-2">
              <Input
                aria-label="社区地址"
                autoComplete="off"
                disabled={
                  !identity || identityMismatch || busy || atCommunityLimit
                }
                maxLength={63}
                onChange={(event) => {
                  setName(event.target.value.toLowerCase());
                  setAvailability(null);
                }}
                placeholder="north-star"
                spellCheck={false}
                value={name}
              />
              <span className="shrink-0 text-sm text-muted-foreground">
                .{HOST_SUFFIX}
              </span>
            </div>
            {name && !validName ? (
              <p className="text-sm text-destructive">
                请使用小写字母、数字和单个连字符。
              </p>
            ) : validName && checkingName ? (
              <p className="text-sm text-muted-foreground">
                正在检查可用性…
              </p>
            ) : availability === false ? (
              <p className="text-sm text-destructive">
                该地址已被占用。
              </p>
            ) : availability === true ? (
              <p className="text-sm text-emerald-600">
                该地址可用。
              </p>
            ) : null}
            <Button
              disabled={
                !identity ||
                identityMismatch ||
                !validName ||
                availability === false ||
                checkingName ||
                busy ||
                atCommunityLimit
              }
              type="submit"
            >
              {action ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : null}
              {action ?? "创建并连接"}
            </Button>
          </form>
        </>
      )}
    </section>
  );
}

function UnpairIdentityButton({
  busy,
  onConfirm,
}: {
  busy: boolean;
  onConfirm: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        disabled={busy}
        onClick={() => setOpen(true)}
      >
        <Unlink className="h-4 w-4" /> 解除身份关联
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>解除此 Hlink 身份关联?</AlertDialogTitle>
          <AlertDialogDescription>
            你的 Builderlab 账户将不再与此 Hlink 密钥关联。你可以稍后重新关联任意密钥,但在关联之前,社区操作仍将不可用。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            onClick={onConfirm}
          >
            解除身份关联
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CommunityRow({
  community,
  busy,
  canConnect,
  onConnect,
  onArchive,
  onUnarchive,
  onTransfer,
  showIconPicker,
}: {
  community: HostedCommunity;
  busy: boolean;
  canConnect: boolean;
  onConnect: () => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onTransfer: (npub: string) => Promise<boolean>;
  showIconPicker: boolean;
}) {
  const [confirmArchive, setConfirmArchive] = React.useState(false);
  const [confirmUnarchive, setConfirmUnarchive] = React.useState(false);
  const [transferOpen, setTransferOpen] = React.useState(false);
  const url = relayUrl(community);
  const archived = Boolean(community.archived_at);
  const displayName = community.name ?? community.slug ?? "托管社区";

  return (
    <li
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-4 ${
        archived ? "opacity-70" : ""
      }`}
      data-testid="hosted-community-row"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {showIconPicker ? <CommunityIconSettingsCard compact /> : null}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{displayName}</p>
          <p
            className="truncate text-xs text-muted-foreground/70"
            data-settings-subcopy
          >
            {community.normalized_host}
            {archived ? " · 已归档" : ""}
          </p>
        </div>
      </div>

      {archived ? (
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !community.id}
            onClick={() => setConfirmUnarchive(true)}
          >
            <ArchiveRestore className="h-4 w-4" /> 取消归档
          </Button>
          <AlertDialog
            open={confirmUnarchive}
            onOpenChange={setConfirmUnarchive}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>取消归档 {displayName}?</AlertDialogTitle>
                <AlertDialogDescription>
                  此地址将重新可连接。归档期间关闭的连接不会自动重新连接。
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>取消</AlertDialogCancel>
                <AlertDialogAction onClick={onUnarchive}>
                  取消归档
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {url && canConnect ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={onConnect}
            >
              连接
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || !community.id}
            onClick={() => setTransferOpen(true)}
          >
            <ArrowLeftRight className="h-4 w-4" /> 转移
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            disabled={busy || !community.id}
            onClick={() => setConfirmArchive(true)}
          >
            <Archive className="h-4 w-4" /> 归档
          </Button>

          <AlertDialog open={confirmArchive} onOpenChange={setConfirmArchive}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>归档 {displayName}?</AlertDialogTitle>
                <AlertDialogDescription>
                  新的和现有的连接都会停止,地址保持保留。归档后,除非取消归档,否则无法在此撤销,并且社区仍会计入你的配额 — 它不会被删除。
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>取消</AlertDialogCancel>
                <AlertDialogAction
                  className={buttonVariants({ variant: "destructive" })}
                  onClick={onArchive}
                >
                  归档
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <TransferOwnershipDialog
            open={transferOpen}
            onOpenChange={setTransferOpen}
            communityName={displayName}
            busy={busy}
            onTransfer={onTransfer}
          />
        </div>
      )}
    </li>
  );
}

function TransferOwnershipDialog({
  open,
  onOpenChange,
  communityName,
  busy,
  onTransfer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  communityName: string;
  busy: boolean;
  onTransfer: (npub: string) => Promise<boolean>;
}) {
  const [npub, setNpub] = React.useState("");
  const npubIsValid = npub.startsWith("npub1") && npub.length >= 50;

  React.useEffect(() => {
    if (!open) setNpub("");
  }, [open]);

  const submit = async () => {
    if (!npubIsValid) return;
    const ok = await onTransfer(npub.trim());
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>转移所有权</DialogTitle>
          <DialogDescription>
            将 {communityName} 转移给另一个人。你会成为普通成员。接收者首先需要已连接的 Hlink 身份,并且此操作无法撤销。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Input
            aria-label="接收者 npub"
            autoComplete="off"
            className="font-mono text-sm"
            placeholder="npub1…"
            spellCheck={false}
            value={npub}
            onChange={(event) => setNpub(event.target.value.trim())}
          />
          {npub.length > 0 && !npubIsValid ? (
            <p className="text-sm text-destructive">
              输入以 npub1 开头的有效 npub。
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="destructive"
            disabled={!npubIsValid || busy}
            onClick={() => void submit()}
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
            转移所有权
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
