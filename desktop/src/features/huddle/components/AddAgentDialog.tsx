import { invoke } from "@tauri-apps/api/core";
import { LoaderCircle } from "lucide-react";
import * as React from "react";

import { ProfileAvatar } from "@/features/profile/ui/ProfileAvatar";
import { Dialog } from "@/shared/ui/dialog";
import { ChooserDialogContent } from "@/shared/ui/chooser-dialog-content";
import type { ManagedAgentBackend } from "@/shared/api/types";

type ManagedAgentSummary = {
  pubkey: string;
  name: string;
  status: string;
  avatar_url: string | null;
  backend: ManagedAgentBackend;
};

type AgentAddResult = {
  ephemeral_added: boolean;
  parent_added: boolean;
  parent_error: string | null;
};

type AddAgentDialogProps = {
  open: boolean;
  onClose: () => void;
  onAdd: (pubkey: string) => Promise<AgentAddResult>;
  currentAgentPubkeys: string[];
};

export function AddAgentDialog({
  open,
  onClose,
  onAdd,
  currentAgentPubkeys,
}: AddAgentDialogProps) {
  const [agents, setAgents] = React.useState<ManagedAgentSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [adding, setAdding] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setAgents([]);
    setLoading(true);
    setAdding(null);
    setError(null);
    setWarning(null);

    invoke<ManagedAgentSummary[]>("list_managed_agents")
      .then((nextAgents) => {
        if (!cancelled) setAgents(nextAgents);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        console.error("Failed to load agents:", e);
        setError("无法加载代理。");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const availableAgents = agents.filter(
    (agent) =>
      !currentAgentPubkeys.some(
        (pubkey) => pubkey.toLowerCase() === agent.pubkey.toLowerCase(),
      ),
  );

  async function handleAdd(agent: ManagedAgentSummary) {
    if (adding) return;
    setAdding(agent.pubkey);
    setError(null);
    setWarning(null);
    let startedForAdd = false;
    try {
      const isLocal = agent.backend.type === "local";
      const needsStart = isLocal
        ? agent.status !== "running"
        : agent.status !== "deployed";
      if (needsStart && isLocal) {
        await invoke("start_managed_agent", { pubkey: agent.pubkey });
        startedForAdd = true;
      }
      const result = await onAdd(agent.pubkey);
      if (needsStart && !isLocal) {
        try {
          await invoke("start_managed_agent", { pubkey: agent.pubkey });
        } catch (startError: unknown) {
          const msg =
            startError instanceof Error
              ? startError.message
              : String(startError);
          setWarning(`已添加到会议，但无法启动代理：${msg}`);
          console.error("Failed to start agent after huddle add:", startError);
          return;
        }
      }
      if (result.parent_error) {
        // Agent was added to the ephemeral channel but parent channel add failed.
        // Show as a warning — don't close the dialog so the user can see it.
        setWarning(
          `已添加到会议，但父频道失败：${result.parent_error}`,
        );
      } else {
        onClose();
      }
    } catch (e: unknown) {
      if (startedForAdd) {
        try {
          await invoke("stop_managed_agent", { pubkey: agent.pubkey });
        } catch (rollbackError: unknown) {
          console.error(
            "Failed to stop agent after huddle add failed:",
            rollbackError,
          );
        }
      }
      const msg = e instanceof Error ? e.message : String(e);
      setError(`添加代理失败：${msg}`);
      console.error("Failed to add agent to huddle:", e);
    } finally {
      setAdding(null);
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open={open}
    >
      <ChooserDialogContent
        className="max-w-xl"
        data-testid="add-huddle-agent-dialog"
        headerSubtitle="选择一个代理加入此会议。"
        scrollAreaClassName="space-y-5"
        title="添加代理"
      >
        {error ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {warning ? (
          <p className="rounded-lg border border-warning/30 bg-warning-bg px-4 py-3 text-sm text-warning">
            {warning}
          </p>
        ) : null}

        {loading ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            正在加载代理…
          </p>
        ) : availableAgents.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            所有可用的代理都已在此会议中。
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {availableAgents.map((agent) => {
              const isAdding = adding === agent.pubkey;
              return (
                <li key={agent.pubkey}>
                  <button
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
                    disabled={adding !== null}
                    onClick={() => void handleAdd(agent)}
                    type="button"
                  >
                    <ProfileAvatar
                      avatarUrl={agent.avatar_url}
                      className="h-9 w-9 shrink-0 text-xs"
                      label={agent.name}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {agent.name}
                    </span>
                    {isAdding ? (
                      <LoaderCircle
                        aria-label={`正在添加 ${agent.name}`}
                        className="h-4 w-4 shrink-0 animate-spin text-muted-foreground"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </ChooserDialogContent>
    </Dialog>
  );
}

export type { AgentAddResult };
