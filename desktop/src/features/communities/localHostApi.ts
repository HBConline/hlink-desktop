import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { invokeTauri } from "@/shared/api/tauri";

export type LocalHostStartResult = {
  relayUrl: string;
  lanIp: string;
  ports: {
    postgres: number;
    redis: number;
    minio: number;
    relay: number;
  };
  status: string;
};

export type LocalHostStatus = {
  running: boolean;
  relayUrl: string | null;
};

export type LocalHostInvite = {
  code: string;
  expiresAt: number;
  maxUses: number | null;
  usesRemaining: number | null;
  url: string;
};

/** Relay 启动编排的进度阶段（Rust `local-host://state` 的 `phase` 字段）。 */
export type LocalHostPhase =
  | "postgres-download"
  | "postgres-initdb"
  | "postgres-start"
  | "redis-download"
  | "redis-start"
  | "minio-download"
  | "minio-start"
  | "relay-start"
  | "ready";

export type LocalHostProgress = {
  downloadedBytes: number;
  totalBytes: number | null;
};

export function localHostStart(
  communityName?: string,
): Promise<LocalHostStartResult> {
  return invokeTauri("local_host_start", {
    config: { communityName: communityName?.trim() || null },
  });
}

export function localHostStop(): Promise<void> {
  return invokeTauri("local_host_stop");
}

export function localHostStatus(): Promise<LocalHostStatus> {
  return invokeTauri("local_host_status");
}

export function localHostMintInvite(): Promise<LocalHostInvite> {
  return invokeTauri("local_host_mint_invite");
}

export function onLocalHostPhase(
  handler: (phase: LocalHostPhase) => void,
): Promise<UnlistenFn> {
  return listen<{ phase: LocalHostPhase }>("local-host://state", (event) =>
    handler(event.payload.phase),
  );
}

export function onLocalHostProgress(
  handler: (progress: LocalHostProgress) => void,
): Promise<UnlistenFn> {
  return listen<LocalHostProgress>("local-host://progress", (event) =>
    handler(event.payload),
  );
}

export function onLocalHostWarning(
  handler: (message: string) => void,
): Promise<UnlistenFn> {
  return listen<{ message: string }>("local-host://warning", (event) =>
    handler(event.payload.message),
  );
}
