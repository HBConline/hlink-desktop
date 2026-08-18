import * as React from "react";
import {
  AlertCircle,
  Brain,
  ExternalLink,
  GalleryVerticalEnd,
  KeyRound,
  Lock,
  Sparkles,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";

import {
  setCardGalleryOpen,
  startCardMint,
} from "@/features/agents/cardMintStore";
import { globalAgentConfigQueryKey } from "@/features/agents/useGlobalAgentConfig";
import {
  cardMintKeyStatus,
  cardMintSaveOpenaiKey,
  type CardMintKeyLayer,
  type SnapshotMemoryLevel,
} from "@/shared/api/tauriPersonas";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Textarea } from "@/shared/ui/textarea";
import { SnapshotOptionMenu } from "./SnapshotOptionMenu";
import {
  isReadOnlyLayer,
  keyPanelTitle,
  showCancelButton,
  showKeyPanel,
  showKeyStatusRow,
  showReadOnlyRow,
} from "./cardMintKeyUtils";

const OPENAI_KEYS_URL = "https://platform.openai.com/api-keys";

/** Same three levels as snapshot export; "Agent only" is the safe default. */
const MEMORY_LEVELS: { value: SnapshotMemoryLevel; label: string }[] = [
  { value: "none", label: "仅 Agent" },
  { value: "core", label: "Agent + 核心记忆" },
  { value: "everything", label: "Agent + 全部记忆" },
];

/**
 * The free alternative, as an action: ordinary snapshot export shares the
 * same importable agent without card art or API spend. Rendered in both the
 * key-setup panel and the normal pre-mint form (the cost disclosure and its
 * escape hatch must be visible BEFORE any spend, not only during onboarding).
 */
function FreeSharePathRow({
  disabled,
  onExportInstead,
}: {
  disabled: boolean;
  onExportInstead?: () => void;
}) {
  return (
    <div
      className="flex items-center justify-between gap-3"
      data-testid="agent-card-free-path"
    >
      <p className="text-xs text-muted-foreground">
        不想花钱？普通导出会共享相同的可导入 Agent —— 免费，只是没有卡片图案。
      </p>
      {onExportInstead ? (
        <Button
          className="shrink-0"
          data-testid="agent-card-export-instead"
          disabled={disabled}
          onClick={onExportInstead}
          size="sm"
          variant="outline"
        >
          不带卡片图案共享
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Mint-a-trading-card dialog — the pre-mint half only: key setup (when
 * needed) → optional style notes → "Mint card". Minting itself runs as a
 * background job in `cardMintStore`: this dialog dispatches and closes, the
 * composer activity rail shows live status, and the finished card opens in
 * the global `AgentCardViewerDialog` (preview, reroll, save, share).
 *
 * The saved PNG carries the agent's `buzz_agent_snapshot` chunk, so sharing
 * the card shares an importable agent (fresh identity, never secrets; memory
 * only when the owner opts in below — plaintext unless the card is locked).
 * All snapshot construction and verification happens in Rust.
 */
export function AgentCardMintDialog({
  agentId,
  agentName,
  canLock,
  onExportInstead,
  onOpenChange,
}: {
  /** Instance pubkey or definition slug — same resolution as snapshot export. */
  agentId: string;
  agentName: string;
  /**
   * True when the agent has a linked instance (a keypair to lock to).
   * Locking is disabled — with an explanation — for bare definitions.
   */
  canLock: boolean;
  /**
   * Free alternative: close this dialog and open the ordinary snapshot
   * export flow (no API spend). Omitted = the action is not rendered.
   */
  onExportInstead?: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [styleNotes, setStyleNotes] = React.useState("");
  const [lockCard, setLockCard] = React.useState(false);
  const [memoryLevel, setMemoryLevel] =
    React.useState<SnapshotMemoryLevel>("none");
  const [keyDraft, setKeyDraft] = React.useState("");
  const [editingKey, setEditingKey] = React.useState(false);

  const queryClient = useQueryClient();

  const effectiveLock = canLock && lockCard;
  // Embedded memory is plaintext in an unlocked card — and unlocked cards
  // are meant to be shared. A locked card encrypts the whole manifest to the
  // (owner, agent) pair, so the plaintext warning would be false there.
  const showMemoryWarning = memoryLevel !== "none" && !effectiveLock;

  // Whether a key already resolves through the agent's env layering, and from
  // which layer. While unknown (loading/error) we treat as if no verified key
  // exists — mint still works fail-open, but we don't assert a key is present.
  const keyStatusQuery = useQuery({
    queryKey: ["cardMintKeyStatus", agentId],
    queryFn: () => cardMintKeyStatus(agentId),
  });
  const keyLayer: CardMintKeyLayer | undefined = keyStatusQuery.data;
  // True when the key resolves from a layer this dialog cannot update.
  const keyIsReadOnly = isReadOnlyLayer(keyLayer);

  // Save the pasted key into the global Agent Defaults env — the same single
  // source of truth every agent inherits. Narrow Rust seam: validated
  // single-key merge, never restarts running agents (the mint re-reads
  // config per call, so no restart is needed for minting).
  const saveKeyMutation = useMutation({
    mutationFn: (key: string) => cardMintSaveOpenaiKey(key),
    onSuccess: () => {
      // The key now lives in global defaults — update the cached layer so the
      // status row shows correctly without waiting for a refetch.
      queryClient.setQueryData<CardMintKeyLayer>(
        ["cardMintKeyStatus", agentId],
        "global",
      );
      // The Agent Defaults editor caches the whole config — refetch it so a
      // later-opened settings view shows the key we just wrote.
      void queryClient.invalidateQueries({
        queryKey: globalAgentConfigQueryKey,
      });
      setKeyDraft("");
      setEditingKey(false);
      toast.success(
        "API 密钥已保存到你的 Agent 默认值中。正在运行的 Agent 会在下次重启时读取它。",
      );
    },
    onError: (error) =>
      toast.error(typeof error === "string" ? error : "无法保存密钥。"),
  });

  function beginMint() {
    // Dispatch to the background store and close: the composer rail shows
    // "Minting card…" and the completion toast opens the viewer.
    startCardMint({
      agentId,
      agentName,
      styleNotes: styleNotes.trim() || undefined,
      lock: effectiveLock,
      memoryLevel: canLock ? memoryLevel : "none",
    });
    onOpenChange(false);
  }

  return (
    <Dialog onOpenChange={onOpenChange} open>
      <DialogContent className="max-w-md" data-testid="agent-card-mint-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            {`创建 ${agentName} 的卡片`}
          </DialogTitle>
          <DialogDescription>
            铸造一张可收藏的集换式卡片，同时作为此 Agent 的可分享、可导入副本。
          </DialogDescription>
        </DialogHeader>

        {showKeyPanel(keyLayer, editingKey) ? (
          <div
            className="flex flex-col gap-4"
            data-testid="agent-card-key-setup"
          >
            <div className="flex flex-col gap-2 rounded-md border border-border p-3">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <KeyRound className="h-3.5 w-3.5" />
                {keyPanelTitle(keyLayer, editingKey)}
              </span>
              {keyIsReadOnly ? (
                // Key resolves from a layer the dialog cannot write to — show
                // a read-only redirect instead of an input that would be
                // shadowed by the higher-priority layer.
                <p
                  className="text-xs text-muted-foreground"
                  data-testid="agent-card-key-readonly"
                >
                  {keyLayer === "agent"
                    ? "此 Agent 的 OpenAI 密钥在其自身的 Agent 设置中设置 —— 请在那里更新。"
                    : keyLayer === "persona"
                      ? "此 Agent 的 OpenAI 密钥来自其关联的角色设置 —— 请在那里更新。"
                      : "此 Agent 的 OpenAI 密钥在进程环境中设置 —— 请在 shell 或启动配置中更新。"}
                </p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    铸造卡片需要付费 —— 它会使用你的密钥通过 OpenAI API
                    生成图案和卡片文字（通常每次铸造远低于 1 美元，由 OpenAI
                    计费）。密钥会作为{" "}
                    <code className="font-mono">OPENAI_API_KEY</code> 保存到你的
                    Agent 默认值环境中 —— 如果之后需要更改，那就是在设置中要更新的那一行。
                  </p>
                  <Button
                    className="w-fit px-0 text-xs"
                    data-testid="agent-card-key-link"
                    onClick={() =>
                      void openUrl(OPENAI_KEYS_URL).catch(() => {
                        toast.error("打开链接失败");
                      })
                    }
                    size="sm"
                    variant="link"
                  >
                    <ExternalLink className="mr-1 h-3 w-3" />
                    在 platform.openai.com 获取密钥
                  </Button>
                  <Input
                    autoFocus
                    data-testid="agent-card-key-input"
                    disabled={saveKeyMutation.isPending}
                    onChange={(e) => setKeyDraft(e.target.value)}
                    placeholder="sk-…"
                    type="password"
                    value={keyDraft}
                  />
                </>
              )}
            </div>
            <FreeSharePathRow
              disabled={saveKeyMutation.isPending}
              onExportInstead={onExportInstead}
            />
            <div className="flex justify-end gap-2">
              {showCancelButton(keyLayer, editingKey) ? (
                <Button
                  data-testid="agent-card-key-cancel"
                  disabled={saveKeyMutation.isPending}
                  onClick={() => {
                    setKeyDraft("");
                    setEditingKey(false);
                  }}
                  variant="outline"
                >
                  取消
                </Button>
              ) : null}
              {!keyIsReadOnly ? (
                <Button
                  data-testid="agent-card-key-save"
                  disabled={
                    saveKeyMutation.isPending || keyDraft.trim().length === 0
                  }
                  onClick={() => saveKeyMutation.mutate(keyDraft.trim())}
                >
                  <KeyRound className="mr-2 h-4 w-4" />
                  {saveKeyMutation.isPending
                    ? "保存中…"
                    : "保存密钥并继续"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Textarea
                onChange={(e) => setStyleNotes(e.target.value)}
                placeholder="用于卡片图案和文字的可选风格说明"
                rows={3}
                value={styleNotes}
              />
              <p className="text-xs text-muted-foreground">
                例如图案“暴风雨之夜、闪电主题”或技能“验证 —— scry
                2”。你的指示优先；你留空的部分会为你设计。
              </p>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <Brain className="h-3.5 w-3.5" />
                  记忆
                </span>
                <span className="text-xs text-muted-foreground">
                  {canLock
                    ? "选择嵌入的 Agent 携带多少记忆。"
                    : "包含记忆需要关联的 Agent 实例 —— 启动一次此 Agent 即可启用。"}
                </span>
              </div>
              {canLock ? (
                <SnapshotOptionMenu
                  ariaLabel="记忆"
                  className="font-medium text-foreground"
                  onValueChange={(value) =>
                    setMemoryLevel(value as SnapshotMemoryLevel)
                  }
                  options={MEMORY_LEVELS}
                  testId="agent-card-memory-trigger"
                  value={memoryLevel}
                />
              ) : (
                <span
                  className="inline-flex h-8 w-auto shrink-0 items-center justify-end px-2 text-sm font-medium"
                  data-testid="agent-card-memory-value"
                >
                  仅 Agent
                </span>
              )}
            </div>
            {showMemoryWarning ? (
              <div
                className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400"
                data-testid="agent-card-memory-warning"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  记忆以 <strong>明文</strong> 形式存储在卡片中，任何持有 PNG
                  的人都能读取 —— 而卡片本就是用来分享的。请锁定卡片或仅与你信任的人分享。
                </p>
              </div>
            ) : null}
            <div className="flex items-start justify-between gap-3 rounded-md border border-border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <Lock className="h-3.5 w-3.5" />
                  锁定卡片
                </span>
                <span className="text-xs text-muted-foreground">
                  {canLock
                    ? "加密嵌入的 Agent，使其只有你和该 Agent 可以导入。其他人只能看到图片。"
                    : "锁定需要关联的 Agent 实例 —— 启动一次此 Agent 即可启用。"}
                </span>
              </div>
              <Switch
                checked={canLock && lockCard}
                data-testid="agent-card-lock-toggle"
                disabled={!canLock}
                onCheckedChange={setLockCard}
              />
            </div>
            {showKeyStatusRow(keyLayer, editingKey) ? (
              <div
                className="flex items-center gap-1 text-xs text-muted-foreground"
                data-testid="agent-card-key-status"
              >
                <KeyRound className="h-3 w-3 shrink-0" />
                <span>正在使用你保存的 OpenAI 密钥</span>
                <span aria-hidden>·</span>
                <Button
                  className="h-auto p-0 text-xs"
                  data-testid="agent-card-update-key"
                  onClick={() => setEditingKey(true)}
                  size="sm"
                  variant="link"
                >
                  更新
                </Button>
              </div>
            ) : null}
            {showReadOnlyRow(keyLayer, editingKey) ? (
              <div
                className="flex items-center gap-1 text-xs text-muted-foreground"
                data-testid="agent-card-key-readonly-row"
              >
                <KeyRound className="h-3 w-3 shrink-0" />
                <span>
                  {keyLayer === "agent"
                    ? "来自 Agent 设置的 OpenAI 密钥"
                    : keyLayer === "persona"
                      ? "来自角色设置的 OpenAI 密钥"
                      : "来自环境的 OpenAI 密钥"}
                </span>
                <span aria-hidden>·</span>
                <Button
                  className="h-auto p-0 text-xs"
                  data-testid="agent-card-key-why"
                  onClick={() => setEditingKey(true)}
                  size="sm"
                  variant="link"
                >
                  为什么？
                </Button>
              </div>
            ) : null}
            <p
              className="text-xs text-muted-foreground"
              data-testid="agent-card-cost-note"
            >
              铸造会使用你的密钥调用 OpenAI API 并产生费用 ——
              通常每次铸造远低于 1 美元，由 OpenAI 计费。它在后台运行（需要几分钟）；期间你可以继续使用 Hlink。
            </p>
            <FreeSharePathRow
              disabled={false}
              onExportInstead={onExportInstead}
            />
            <div className="flex items-center justify-between gap-2">
              <Button
                className="px-0 text-xs"
                data-testid="agent-card-open-gallery"
                onClick={() => {
                  onOpenChange(false);
                  setCardGalleryOpen(true);
                }}
                size="sm"
                variant="link"
              >
                <GalleryVerticalEnd className="mr-1 h-3 w-3" />
                查看已铸造的卡片
              </Button>
              <Button onClick={beginMint} data-testid="agent-card-mint">
                <Sparkles className="mr-2 h-4 w-4" />
                铸造卡片
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
